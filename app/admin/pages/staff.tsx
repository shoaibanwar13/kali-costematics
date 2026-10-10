"use client";

import { useState } from "react";
import Link from "next/link";
import { adminFetch, formatDate, useAction, useAdminQuery } from "../lib/adminApi";
import { CopyButton } from "../ui/b-util";
import { Badge, Button, Card, ConfirmButton, DataTable, ErrorBanner, FormError, Modal, PageHeader, Select, Tabs, TextInput, useToast, type Column } from "../ui/kit";

type Role = { id: number; code: string; name: string; permissions: string[]; is_builtin: boolean; active: boolean };
type Member = { user_id: number; name: string; email: string; role_id: number; role_name: string; active: boolean; account_active: boolean; branch_ids: number[]; created_at: string };
type Branch = { id: number; name: string; active: boolean };
type Invite = { id: number; email: string; role_id: number; branch_ids: number[]; status: string; created_at: string; expires_at: string; link?: string; delivery?: "manual" | "email_sent" | "email_failed"; in_app?: boolean };
type Permission = { key: string; label: string };
type Tab = "team" | "roles" | "invitations";

const branchLabel = (ids: number[], branches: Branch[]) => ids.map((id) => branches.find((row) => row.id === id)?.name ?? `#${id}`).join(", ");

export default function StaffPage() {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("team");
  const [memberOpen, setMemberOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<Role | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [replacingInvite, setReplacingInvite] = useState<Invite | null>(null);
  const [newLink, setNewLink] = useState("");
  const [lastDelivery, setLastDelivery] = useState<Invite["delivery"]>("manual");
  const [lastInApp, setLastInApp] = useState(false);
  const [staffActionError, setStaffActionError] = useState<string | null>(null);
  const members = useAdminQuery("staff-members", () => adminFetch<Member[]>("/admin/staff/members"));
  const roles = useAdminQuery("staff-roles", () => adminFetch<Role[]>("/admin/staff/roles"));
  const branches = useAdminQuery("staff-branches", () => adminFetch<Branch[]>("/admin/branches"));
  const invitations = useAdminQuery("staff-invites", () => adminFetch<Invite[]>("/admin/staff/invitations"));
  const permissions = useAdminQuery("staff-permissions", () => adminFetch<Permission[]>("/admin/staff/permissions"));
  const refresh = () => { members.reload(); roles.reload(); invitations.reload(); };
  const activeRoles = (roles.data ?? []).filter((role) => role.active);
  const activeBranches = (branches.data ?? []).filter((branch) => branch.active);
  const setStaffActive = async (row: Member) => {
    setStaffActionError(null);
    try {
      await adminFetch(`/admin/staff/members/${row.user_id}`, { method: "PATCH", json: { active: !row.active } });
      members.reload();
      toast(row.active ? "Staff access disabled" : "Staff access enabled");
    } catch (failure) {
      setStaffActionError(failure instanceof Error ? failure.message : "Could not change staff access");
    }
  };
  const removeStaff = async (row: Member) => {
    setStaffActionError(null);
    try {
      await adminFetch(`/admin/staff/members/${row.user_id}`, { method: "DELETE" });
      members.reload();
      invitations.reload();
      toast("Staff access removed; customer account kept");
    } catch (failure) {
      setStaffActionError(failure instanceof Error ? failure.message : "Could not remove staff access");
    }
  };

  const teamColumns: Column<Member>[] = [
    { key: "person", header: "Staff member", render: (row) => <><strong>{row.name}</strong><br /><span className="adm-muted">{row.email}</span></> },
    { key: "role", header: "Role", render: (row) => row.role_name },
    { key: "branches", header: "Assigned branches", render: (row) => branchLabel(row.branch_ids, branches.data ?? []) },
    { key: "status", header: "Access", render: (row) => <Badge>{row.active && row.account_active ? "Active" : "Inactive"}</Badge> },
    { key: "actions", header: "", align: "right", render: (row) => <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><Button size="sm" onClick={() => setEditingMember(row)}>Edit access</Button><Button size="sm" onClick={() => setStaffActive(row)} disabled={!row.account_active && !row.active}>{row.active ? "Disable" : "Enable"}</Button><ConfirmButton size="sm" confirmLabel="Remove access" onConfirm={() => removeStaff(row)}>Remove</ConfirmButton></span> },
  ];
  const roleColumns: Column<Role>[] = [
    { key: "name", header: "Role", render: (row) => <><strong>{row.name}</strong>{row.is_builtin && <span className="adm-muted"> · Built in</span>}</> },
    { key: "permissions", header: "Permissions", render: (row) => `${row.permissions.length} capabilities` },
    { key: "status", header: "Status", render: (row) => <Badge>{row.active ? "Active" : "Inactive"}</Badge> },
    { key: "actions", header: "", align: "right", render: (row) => row.is_builtin ? <span className="adm-muted">Create a custom role to change</span> : <Button size="sm" onClick={() => setEditingRole(row)}>Edit role</Button> },
  ];
  const revoke = async (id: number) => {
    try {
      await adminFetch(`/admin/staff/invitations/${id}/revoke`, { method: "POST" });
      invitations.reload();
      toast("Invitation revoked");
    } catch (failure) {
      toast(failure instanceof Error ? failure.message : "Could not revoke invitation");
    }
  };
  const inviteColumns: Column<Invite>[] = [
    { key: "email", header: "Email", render: (row) => <strong>{row.email}</strong> },
    { key: "role", header: "Role", render: (row) => roles.data?.find((role) => role.id === row.role_id)?.name ?? `#${row.role_id}` },
    { key: "branches", header: "Branches", render: (row) => branchLabel(row.branch_ids, branches.data ?? []) },
    { key: "expires", header: "Expires", secondary: true, render: (row) => formatDate(row.expires_at, true) },
    { key: "status", header: "Status", render: (row) => <Badge>{row.status}</Badge> },
    { key: "actions", header: "", align: "right", render: (row) => row.status === "pending" ? <><Button size="sm" onClick={() => { setReplacingInvite(row); setInviteOpen(true); }}>Replace link</Button> <ConfirmButton confirmLabel="Revoke link" onConfirm={() => revoke(row.id)}>Revoke</ConfirmButton></> : null },
  ];

  const actions = tab === "team" ? <Button variant="primary" onClick={() => setMemberOpen(true)}>Add existing account</Button>
    : tab === "roles" ? <Button variant="primary" onClick={() => setRoleOpen(true)}>Create custom role</Button>
    : <Button variant="primary" onClick={() => setInviteOpen(true)}>Create invitation</Button>;
  return <>
    <PageHeader eyebrow="Store · Access" title="Staff & permissions" actions={actions} />
    <Tabs<Tab> tabs={[{ key: "team", label: "Team", count: members.data?.length }, { key: "roles", label: "Roles", count: roles.data?.length }, { key: "invitations", label: "Invitations", count: invitations.data?.filter((row) => row.status === "pending").length }]} value={tab} onChange={setTab} label="Staff access" />
    <p className="adm-muted">Owners keep full access. Staff permissions are checked on every API request and can be disabled immediately. Branch assignments limit physical inventory; online orders and other store-wide modules follow the selected role.</p>
    <ErrorBanner error={members.error || roles.error || branches.error || invitations.error || permissions.error} onRetry={refresh} />
    <ErrorBanner error={staffActionError} />

    {tab === "team" && <>
      <DataTable columns={teamColumns} rows={members.data} rowKey={(row) => row.user_id} loading={members.loading} empty="No staff members yet. Invite someone or add an existing Google-verified account." caption="Staff members" />
      <div style={{ marginTop: 20 }}><Card title="How staff sign in"><p className="adm-muted">After accepting an invitation, staff open <Link href="/admin">kalicosmetic.com/admin</Link>. They see the sections allowed by their role. Use Disable to pause staff access, or Remove to revoke it while preserving the customer account and order history. Google-verified accounts can accept through their Kali inbox; new accounts need the private link.</p></Card></div>
    </>}
    {tab === "roles" && <DataTable columns={roleColumns} rows={roles.data} rowKey={(row) => row.id} loading={roles.loading} empty="No roles available." caption="Staff roles" />}
    {tab === "invitations" && <>
      {newLink && <div style={{ marginBottom: 20 }}><Card title={lastDelivery === "email_sent" ? "Invitation email sent" : "Copy this one-time link now"}><p className="adm-muted">{lastDelivery === "email_sent" ? "An email was sent to the invited address." : lastDelivery === "email_failed" ? "Email delivery failed. Share this link privately yourself." : "No email was sent because mail delivery is not configured. Share this link privately yourself."} {lastInApp ? "The verified account also has an invitation in its Kali inbox." : ""} The link expires in 48 hours and is shown only until you leave this page.</p><p style={{ overflowWrap: "anywhere" }}>{newLink}</p><CopyButton text={newLink} label="Copy invitation link" /></Card></div>}
      <DataTable columns={inviteColumns} rows={invitations.data} rowKey={(row) => row.id} loading={invitations.loading} empty="No invitations yet." caption="Staff invitations" />
    </>}

    {(memberOpen || editingMember) && <MemberModal key={editingMember?.user_id ?? "new"} member={editingMember} roles={activeRoles} branches={activeBranches} onClose={() => { setMemberOpen(false); setEditingMember(null); }} onSaved={() => { refresh(); toast(editingMember ? "Staff access updated" : "Staff member added"); setMemberOpen(false); setEditingMember(null); }} />}
    {(roleOpen || editingRole) && <RoleModal key={editingRole?.id ?? "new"} role={editingRole} permissions={permissions.data ?? []} onClose={() => { setRoleOpen(false); setEditingRole(null); }} onSaved={() => { refresh(); toast(editingRole ? "Role updated" : "Custom role created"); setRoleOpen(false); setEditingRole(null); }} />}
    {inviteOpen && <InviteModal key={replacingInvite?.id ?? "new"} initial={replacingInvite} members={members.data ?? []} roles={activeRoles} branches={activeBranches} onManageExisting={(member) => { setInviteOpen(false); setReplacingInvite(null); setTab("team"); setEditingMember(member); }} onClose={() => { setInviteOpen(false); setReplacingInvite(null); }} onSaved={(invite) => { setNewLink(invite.link ?? ""); setLastDelivery(invite.delivery); setLastInApp(Boolean(invite.in_app)); setTab("invitations"); invitations.reload(); setInviteOpen(false); setReplacingInvite(null); toast(invite.delivery === "email_sent" ? "Invitation emailed" : "Invitation link created — share it privately"); }} />}
  </>;
}

function BranchChoices({ branches, values, onChange }: { branches: Branch[]; values: number[]; onChange: (next: number[]) => void }) {
  return <fieldset className="adm-form"><legend>Assigned branches</legend>{branches.map((branch) => <label key={branch.id} className="adm-toggle-row"><input type="checkbox" checked={values.includes(branch.id)} onChange={(event) => onChange(event.target.checked ? [...values, branch.id] : values.filter((id) => id !== branch.id))} />{branch.name}</label>)}</fieldset>;
}

function RoleChoice({ roles, value, onChange }: { roles: Role[]; value: number; onChange: (next: number) => void }) {
  return <Select label="Role" value={String(value)} onChange={(event) => onChange(Number(event.target.value))} options={roles.map((role) => ({ value: String(role.id), label: role.name }))} />;
}

function MemberModal({ member, roles, branches, onClose, onSaved }: { member: Member | null; roles: Role[]; branches: Branch[]; onClose: () => void; onSaved: () => void }) {
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState(member?.role_id ?? roles[0]?.id ?? 0);
  const [branchIds, setBranchIds] = useState(member?.branch_ids ?? []);
  const [active, setActive] = useState(member?.active ?? true);
  const action = useAction();
  const save = async () => {
    const result = await action.run(() => adminFetch<Member>(member ? `/admin/staff/members/${member.user_id}` : "/admin/staff/members", {
      method: member ? "PATCH" : "POST", json: member ? { role_id: roleId, branch_ids: branchIds, active } : { email: email.trim(), role_id: roleId, branch_ids: branchIds },
    }));
    if (result) onSaved();
  };
  return <Modal open onClose={onClose} title={member ? `Edit ${member.name}` : "Add existing account"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={!roleId || branchIds.length === 0 || (!member && !email.includes("@"))} onClick={save}>Save access</Button></>}>
    <div className="adm-form">{member ? <p className="adm-muted">{member.email}</p> : <><TextInput label="Google-verified account email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} /><p className="adm-muted">This person must have signed in to Kali with Google at least once. For a new account, use a one-time invitation instead.</p></>}
      <RoleChoice roles={roles} value={roleId} onChange={setRoleId} />
      <BranchChoices branches={branches} values={branchIds} onChange={setBranchIds} />
      {member && <label className="adm-toggle-row"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />Active staff access</label>}
      <FormError message={action.error} />
    </div>
  </Modal>;
}

function RoleModal({ role, permissions, onClose, onSaved }: { role: Role | null; permissions: Permission[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);
  const [active, setActive] = useState(role?.active ?? true);
  const action = useAction();
  const save = async () => {
    const result = await action.run(() => adminFetch<Role>(role ? `/admin/staff/roles/${role.id}` : "/admin/staff/roles", {
      method: role ? "PATCH" : "POST", json: { name: name.trim(), permissions: selected, ...(role ? { active } : {}) },
    }));
    if (result) onSaved();
  };
  return <Modal open wide onClose={onClose} title={role ? `Edit ${role.name}` : "Create custom role"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={name.trim().length < 2 || selected.length === 0} onClick={save}>Save role</Button></>}>
    <div className="adm-form"><TextInput label="Role name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
      <fieldset><legend>Capabilities</legend><p className="adm-muted">Choose only what this role needs. New permissions take effect immediately for every assigned staff member.</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: "4px 16px" }}>
          {permissions.map((permission) => <label key={permission.key} className="adm-toggle-row"><input type="checkbox" checked={selected.includes(permission.key)} onChange={(event) => setSelected(event.target.checked ? [...selected, permission.key] : selected.filter((key) => key !== permission.key))} /><span>{permission.label}<br /><small className="adm-muted">{permission.key}</small></span></label>)}
        </div>
      </fieldset>
      {role && <label className="adm-toggle-row"><input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />Active role</label>}
      <FormError message={action.error} />
    </div>
  </Modal>;
}

function InviteModal({ initial, members, roles, branches, onManageExisting, onClose, onSaved }: { initial: Invite | null; members: Member[]; roles: Role[]; branches: Branch[]; onManageExisting: (member: Member) => void; onClose: () => void; onSaved: (invite: Invite) => void }) {
  const [email, setEmail] = useState(initial?.email ?? "");
  const [roleId, setRoleId] = useState(initial && roles.some((role) => role.id === initial.role_id) ? initial.role_id : (roles[0]?.id ?? 0));
  const [branchIds, setBranchIds] = useState<number[]>(initial?.branch_ids.filter((id) => branches.some((branch) => branch.id === id)) ?? []);
  const action = useAction();
  const existingMember = members.find((member) => member.email.toLowerCase() === email.trim().toLowerCase());
  const save = async () => {
    const result = await action.run(() => adminFetch<Invite>("/admin/staff/invitations", { method: "POST", json: { email: email.trim(), role_id: roleId, branch_ids: branchIds } }));
    if (result?.link) onSaved(result);
  };
  return <Modal open onClose={onClose} title={initial ? "Replace invitation link" : "Invite a staff member"} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={action.busy} disabled={Boolean(existingMember) || !email.includes("@") || !roleId || !branchIds.length} onClick={save}>{initial ? "Replace old link" : "Create one-time link"}</Button></>}>
    <div className="adm-form"><TextInput label="Staff email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
      {existingMember && <div className="adm-error" role="status"><span>This account is already staff. Edit or disable its access in Team, or remove its staff access before sending a new invitation.</span><Button size="sm" onClick={() => onManageExisting(existingMember)}>Edit existing staff</Button></div>}
      <RoleChoice roles={roles} value={roleId} onChange={setRoleId} />
      <BranchChoices branches={branches} values={branchIds} onChange={setBranchIds} />
      <p className="adm-muted">{initial ? "This creates a new link and revokes the old unused one. " : ""}The link works once for 48 hours. A verified Kali account will see it in their inbox. Email is sent only when SMTP is configured; otherwise you must copy and privately share the link.</p>
      <FormError message={action.error} />
    </div>
  </Modal>;
}
