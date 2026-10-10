"""Owner-only staff and role management, plus the current admin access summary."""
import hashlib
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .database import get_db
from .config import get_settings
from . import emails
from .models import AdminAction, Branch, StaffBranch, StaffInvitation, StaffMember, StaffRole, User
from .notifications import record as record_notification
from .rbac import PERMISSIONS, active_membership, assigned_branch_ids
from .schemas import TokenOut, UserOut
from .security import admin_user, create_token, current_user, hash_password, optional_user, owner_user, verify_password
from .services import send_email

staff_router = APIRouter(prefix="/admin")
invitation_router = APIRouter(prefix="/staff/invitations")
log = logging.getLogger("kali.staff")
Db = Annotated[Session, Depends(get_db)]
Admin = Annotated[User, Depends(admin_user)]
Owner = Annotated[User, Depends(owner_user)]


class RoleIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    permissions: list[str] = Field(min_length=1, max_length=len(PERMISSIONS))


class RolePatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    permissions: list[str] | None = None
    active: bool | None = None


class StaffIn(BaseModel):
    email: EmailStr
    role_id: int
    branch_ids: list[int] = Field(min_length=1)


class StaffPatch(BaseModel):
    role_id: int | None = None
    branch_ids: list[int] | None = None
    active: bool | None = None


class InvitationIn(StaffIn):
    pass


class InvitationTokenIn(BaseModel):
    token: str = Field(min_length=30, max_length=150)


class AccountInvitationIn(BaseModel):
    invite_id: int = Field(gt=0)


class InvitationAcceptIn(InvitationTokenIn):
    name: str | None = Field(default=None, max_length=120)
    password: str | None = Field(default=None, max_length=128)


def valid_permissions(values: list[str]) -> list[str]:
    clean = list(dict.fromkeys(values))
    unknown = sorted(set(clean) - PERMISSIONS.keys())
    if unknown:
        raise HTTPException(422, f"Unknown permissions: {', '.join(unknown)}")
    if not clean:
        raise HTTPException(422, "Choose at least one permission")
    return clean


def role_or_404(db: Session, role_id: int) -> StaffRole:
    role = db.get(StaffRole, role_id)
    if not role:
        raise HTTPException(404, "Role not found")
    return role


def active_role(db: Session, role_id: int) -> StaffRole:
    role = role_or_404(db, role_id)
    if not role.active:
        raise HTTPException(409, "Choose an active role")
    return role


def valid_branches(db: Session, branch_ids: list[int]) -> list[int]:
    ids = list(dict.fromkeys(branch_ids))
    if not ids:
        raise HTTPException(422, "Choose at least one branch")
    active = set(db.scalars(select(Branch.id).where(Branch.id.in_(ids), Branch.active.is_(True))))
    if active != set(ids):
        raise HTTPException(422, "Every assigned branch must exist and be active")
    return ids


def role_out(role: StaffRole) -> dict:
    return {"id": role.id, "code": role.code, "name": role.name, "permissions": role.permissions,
            "is_builtin": role.is_builtin, "active": role.active}


def member_out(db: Session, member: StaffMember) -> dict:
    user = db.get(User, member.user_id)
    branches = list(db.scalars(select(StaffBranch.branch_id).where(StaffBranch.user_id == member.user_id).order_by(StaffBranch.branch_id)))
    return {"user_id": user.id, "name": user.name, "email": user.email, "role_id": member.role_id,
            "role_name": member.role.name, "active": member.active, "account_active": user.is_active,
            "branch_ids": branches, "created_at": member.created_at}


def invitation_out(invite: StaffInvitation) -> dict:
    now = datetime.now(timezone.utc)
    expiry = invite.expires_at.replace(tzinfo=timezone.utc) if invite.expires_at.tzinfo is None else invite.expires_at
    status = "used" if invite.used_at else "revoked" if invite.revoked_at else "expired" if expiry <= now else "pending"
    return {"id": invite.id, "email": invite.email, "role_id": invite.role_id,
            "branch_ids": invite.branch_ids, "status": status, "created_at": invite.created_at,
            "expires_at": invite.expires_at}


def invitation_for_token(db: Session, token: str, *, lock: bool = False) -> StaffInvitation:
    digest = hashlib.sha256(token.encode()).hexdigest()
    stmt = select(StaffInvitation).where(StaffInvitation.token_hash == digest)
    invite = db.scalar(stmt.with_for_update() if lock else stmt)
    if not invite or invitation_out(invite)["status"] != "pending":
        raise HTTPException(404, "Invitation is invalid or expired")
    return invite


def invitation_for_account(db: Session, invite_id: int, user: User, *, lock: bool = False) -> StaffInvitation:
    stmt = select(StaffInvitation).where(StaffInvitation.id == invite_id)
    invite = db.scalar(stmt.with_for_update() if lock else stmt)
    if not invite or invitation_out(invite)["status"] != "pending":
        raise HTTPException(404, "Invitation is invalid or expired")
    if not user.google_sub or user.email.lower() != invite.email:
        raise HTTPException(403, "Sign in with the invited, Google-verified account")
    if user.is_admin or db.get(StaffMember, user.id):
        raise HTTPException(409, "This account already has admin access")
    return invite


def finish_invitation(db: Session, invite: StaffInvitation, user: User, branches: list[int]) -> TokenOut:
    try:
        member = StaffMember(user_id=user.id, role_id=invite.role_id, active=True)
        db.add(member)
        db.flush()
        db.add_all(StaffBranch(user_id=user.id, branch_id=branch_id) for branch_id in branches)
        invite.used_at = datetime.now(timezone.utc)
        db.add(AdminAction(user_id=user.id, method="POST", path="/api/v1/staff/invitations/accept",
                           status_code=200, source="staff-invite"))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This invitation could not be accepted; the account or assignment changed")
    db.refresh(user)
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user))


@staff_router.get("/access")
def admin_access(db: Db, admin: Admin):
    if admin.is_admin:
        permissions = list(PERMISSIONS)
        branches = list(db.scalars(select(Branch.id).order_by(Branch.id)))
        role = "Owner"
    else:
        member = active_membership(db, admin)
        if not member:
            raise HTTPException(403, "Staff access is unavailable")
        permissions = member.role.permissions
        branches = sorted(assigned_branch_ids(db, admin) or [])
        role = member.role.name
    return {"id": admin.id, "name": admin.name, "email": admin.email, "is_admin": admin.is_admin,
            "role": role, "permissions": permissions, "branch_ids": branches}


@staff_router.get("/staff/permissions")
def list_permissions(_: Owner):
    return [{"key": key, "label": label} for key, label in PERMISSIONS.items()]


@staff_router.get("/staff/roles")
def list_roles(db: Db, _: Owner):
    return [role_out(role) for role in db.scalars(select(StaffRole).order_by(StaffRole.is_builtin.desc(), StaffRole.name))]


@staff_router.post("/staff/roles", status_code=201)
def create_role(data: RoleIn, db: Db, _: Owner):
    name = data.name.strip()
    if len(name) < 2:
        raise HTTPException(422, "Role name is too short")
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:32] or "role"
    code = base
    suffix = 2
    while db.scalar(select(StaffRole.id).where(StaffRole.code == code)):
        code = f"{base[:30]}-{suffix}"
        suffix += 1
    role = StaffRole(code=code, name=name, permissions=valid_permissions(data.permissions),
                     is_builtin=False, active=True)
    db.add(role)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Role code already exists")
    db.refresh(role)
    return role_out(role)


@staff_router.patch("/staff/roles/{role_id}")
def update_role(role_id: int, data: RolePatch, db: Db, _: Owner):
    role = role_or_404(db, role_id)
    if role.is_builtin:
        raise HTTPException(409, "Built-in roles are fixed; create a custom role to change permissions")
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes:
        if not changes["name"] or len(changes["name"].strip()) < 2:
            raise HTTPException(422, "Role name is too short")
        role.name = changes["name"].strip()
    if "permissions" in changes:
        role.permissions = valid_permissions(changes["permissions"] or [])
    if "active" in changes:
        if changes["active"] is None:
            raise HTTPException(422, "Active must be true or false")
        if changes["active"] is False and db.scalar(select(func.count()).select_from(StaffMember)
                                                        .where(StaffMember.role_id == role.id, StaffMember.active.is_(True))):
            raise HTTPException(409, "Move or deactivate this role's staff before disabling it")
        role.active = changes["active"]
    db.commit()
    return role_out(role)


@staff_router.get("/staff/members")
def list_members(db: Db, _: Owner):
    members = db.scalars(select(StaffMember).order_by(StaffMember.created_at, StaffMember.user_id)).all()
    return [member_out(db, member) for member in members]


@staff_router.post("/staff/members", status_code=201)
def add_member(data: StaffIn, db: Db, _: Owner):
    user = db.scalar(select(User).where(func.lower(User.email) == data.email.lower()))
    if not user:
        raise HTTPException(404, "Account not found. Ask this person to sign in with Google first, then assign a role.")
    if user.is_admin:
        raise HTTPException(409, "Owner accounts cannot be converted to staff")
    if not user.is_active:
        raise HTTPException(409, "Reactivate this account before assigning staff access")
    if not user.google_sub:
        raise HTTPException(409, "For a direct assignment, the account must first verify its email with Google sign-in")
    if db.get(StaffMember, user.id):
        raise HTTPException(409, "This account is already staff; edit its assignment instead")
    active_role(db, data.role_id)
    branches = valid_branches(db, data.branch_ids)
    member = StaffMember(user_id=user.id, role_id=data.role_id, active=True)
    db.add(member)
    db.flush()
    db.add_all(StaffBranch(user_id=user.id, branch_id=branch_id) for branch_id in branches)
    db.commit()
    return member_out(db, member)


@staff_router.patch("/staff/members/{user_id}")
def update_member(user_id: int, data: StaffPatch, db: Db, _: Owner):
    member = db.get(StaffMember, user_id)
    if not member:
        raise HTTPException(404, "Staff member not found")
    changes = data.model_dump(exclude_unset=True)
    selected_role = member.role
    if "role_id" in changes:
        if changes["role_id"] is None:
            raise HTTPException(422, "Choose a role")
        selected_role = active_role(db, changes["role_id"])
        member.role_id = changes["role_id"]
    if "branch_ids" in changes:
        branches = valid_branches(db, changes["branch_ids"] or [])
        db.query(StaffBranch).filter(StaffBranch.user_id == user_id).delete(synchronize_session=False)
        db.add_all(StaffBranch(user_id=user_id, branch_id=branch_id) for branch_id in branches)
    if "active" in changes:
        if changes["active"] is None:
            raise HTTPException(422, "Active must be true or false")
        if changes["active"] is True:
            if not selected_role.active or not db.get(User, user_id).is_active:
                raise HTTPException(409, "Reactivate the role and account before restoring staff access")
            current_branches = changes.get("branch_ids") or list(db.scalars(select(StaffBranch.branch_id)
                                                                             .where(StaffBranch.user_id == user_id)))
            valid_branches(db, current_branches)
        member.active = changes["active"]
    db.commit()
    db.expire(member, ["role"])
    return member_out(db, member)


@staff_router.delete("/staff/members/{user_id}")
def remove_member(user_id: int, db: Db, _: Owner):
    """Revoke staff access, not the person's Kali customer account or order history."""
    member = db.get(StaffMember, user_id)
    if not member:
        raise HTTPException(404, "Staff member not found")
    user = db.get(User, user_id)
    if not user or user.is_admin:
        raise HTTPException(409, "Owner access cannot be removed here")
    # A still-pending invitation must not recreate access after the removal.
    now = datetime.now(timezone.utc)
    for invite in db.scalars(select(StaffInvitation).where(StaffInvitation.email == user.email.lower(),
                                                            StaffInvitation.used_at.is_(None),
                                                            StaffInvitation.revoked_at.is_(None))):
        invite.revoked_at = now
    db.query(StaffBranch).filter(StaffBranch.user_id == user_id).delete(synchronize_session=False)
    db.delete(member)
    db.commit()
    return {"user_id": user_id, "account_preserved": True}


@staff_router.get("/staff/invitations")
def list_invitations(db: Db, _: Owner):
    rows = db.scalars(select(StaffInvitation).order_by(StaffInvitation.id.desc()).limit(100)).all()
    return [invitation_out(row) for row in rows]


@staff_router.post("/staff/invitations", status_code=201)
def create_invitation(data: InvitationIn, db: Db, owner: Owner):
    email = data.email.lower()
    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing and existing.is_admin:
        raise HTTPException(409, "This is an owner account and cannot be invited as staff")
    if existing and db.get(StaffMember, existing.id):
        raise HTTPException(409, "This account is already staff. Edit, disable, or remove its access in the Team tab")
    if existing and not existing.is_active:
        raise HTTPException(409, "This account is disabled; reactivate it before inviting")
    role = active_role(db, data.role_id)
    branches = valid_branches(db, data.branch_ids)
    now = datetime.now(timezone.utc)
    for older in db.scalars(select(StaffInvitation).where(StaffInvitation.email == email,
                                                           StaffInvitation.used_at.is_(None),
                                                           StaffInvitation.revoked_at.is_(None))):
        older.revoked_at = now
    token = secrets.token_urlsafe(32)
    invite = StaffInvitation(email=email, token_hash=hashlib.sha256(token.encode()).hexdigest(),
                             role_id=data.role_id, branch_ids=branches, created_by=owner.id,
                             expires_at=now + timedelta(hours=48))
    db.add(invite)
    db.flush()
    settings = get_settings()
    link = f"{settings.public_url.rstrip('/')}/staff/accept#token={token}"
    in_app = bool(existing and existing.google_sub)
    if in_app:
        # Only Google-verified accounts receive a personal inbox link. An unverified
        # password account might have pre-claimed somebody else's email address.
        # The inbox URL contains only an invite id, never the one-time token.
        record_notification(db, existing.id, "staff_invite", "You're invited to the Kali team",
                            "Open this invitation within 48 hours. If it has expired, ask the owner for a new link.",
                            f"{settings.public_url.rstrip('/')}/staff/accept?invite={invite.id}", source="staff-invite")
    db.commit()
    db.refresh(invite)
    # The fragment is not sent to the web server, reverse proxy, or Referer headers.
    delivery = "manual"
    if settings.smtp_host:
        names = list(db.scalars(select(Branch.name).where(Branch.id.in_(branches)).order_by(Branch.id)))
        try:
            send_email(email, *emails.staff_invitation(link, role.name, names))
            delivery = "email_sent"
        except Exception:
            log.exception("Staff invitation email failed for invitation %s", invite.id)
            delivery = "email_failed"
    return {**invitation_out(invite), "link": link, "delivery": delivery, "in_app": in_app}


@staff_router.post("/staff/invitations/{invite_id}/revoke")
def revoke_invitation(invite_id: int, db: Db, _: Owner):
    invite = db.get(StaffInvitation, invite_id)
    if not invite:
        raise HTTPException(404, "Invitation not found")
    if invite.used_at:
        raise HTTPException(409, "This invitation has already been used")
    if not invite.revoked_at:
        invite.revoked_at = datetime.now(timezone.utc)
        db.commit()
    return invitation_out(invite)


@invitation_router.post("/inspect")
def inspect_invitation(data: InvitationTokenIn, db: Db):
    invite = invitation_for_token(db, data.token)
    role = active_role(db, invite.role_id)
    branches = valid_branches(db, invite.branch_ids)
    names = list(db.execute(select(Branch.id, Branch.name).where(Branch.id.in_(branches))).all())
    return {"email": invite.email, "role": role.name, "branches": [{"id": ident, "name": name} for ident, name in names],
            "existing_account": bool(db.scalar(select(User.id).where(func.lower(User.email) == invite.email))),
            "expires_at": invite.expires_at}


@invitation_router.post("/inspect-account")
def inspect_account_invitation(data: AccountInvitationIn, db: Db, user: User = Depends(current_user)):
    invite = invitation_for_account(db, data.invite_id, user)
    role = active_role(db, invite.role_id)
    branches = valid_branches(db, invite.branch_ids)
    names = list(db.execute(select(Branch.id, Branch.name).where(Branch.id.in_(branches))).all())
    return {"email": invite.email, "role": role.name, "branches": [{"id": ident, "name": name} for ident, name in names],
            "existing_account": True, "expires_at": invite.expires_at}


@invitation_router.post("/accept-account", response_model=TokenOut)
def accept_account_invitation(data: AccountInvitationIn, db: Db, user: User = Depends(current_user)):
    invite = invitation_for_account(db, data.invite_id, user, lock=True)
    active_role(db, invite.role_id)
    branches = valid_branches(db, invite.branch_ids)
    return finish_invitation(db, invite, user, branches)


@invitation_router.post("/accept", response_model=TokenOut)
def accept_invitation(data: InvitationAcceptIn, db: Db, current: User | None = Depends(optional_user)):
    invite = invitation_for_token(db, data.token, lock=True)
    active_role(db, invite.role_id)
    branches = valid_branches(db, invite.branch_ids)
    user = db.scalar(select(User).where(func.lower(User.email) == invite.email))
    if user:
        if user.is_admin or db.get(StaffMember, user.id):
            raise HTTPException(409, "This account already has admin access")
        if not user.is_active:
            raise HTTPException(409, "This account is disabled")
        if current is None or current.id != user.id:
            if not data.password or not verify_password(data.password, user.password_hash):
                raise HTTPException(403, "Sign in with the invited account or enter its current password")
    else:
        if current is not None:
            raise HTTPException(409, "Sign out of the other account before accepting this invitation")
        name = (data.name or "").strip()
        if len(name) < 2 or not data.password or len(data.password) < 8:
            raise HTTPException(422, "Enter a name and a password of at least eight characters")
        user = User(name=name, email=invite.email, password_hash=hash_password(data.password), is_admin=False,
                    is_active=True)
        db.add(user)
        db.flush()
    return finish_invitation(db, invite, user, branches)
