# Staff roles and permissions

The existing `users.is_admin` flag remains the store-owner account with unrestricted access. Staff accounts use one role and one or more assigned branches; they are never marked `is_admin`. Only owners can create branches, roles, assignments, and invitations. Unknown admin API routes deny staff by default.

## Onboarding

Open **Admin → Staff & permissions → Invitations**, choose an active role and branches, then create a one-time link. The link expires after 48 hours, is invalid after use, and can be revoked. The raw token appears only once in the owner UI; the invitation table stores a SHA-256 digest. A Google-verified existing Kali account also receives a personal Kali inbox notification with a tokenless, account-protected acceptance URL. An unverified account never receives an in-app invitation merely because its email string matches.

When SMTP is configured, the new link is emailed synchronously and the owner sees whether delivery succeeded. Without SMTP, **no email is sent**: the owner must copy the link and share it privately. The production server currently needs SMTP credentials to enable mail delivery. The list's **Replace link** action generates a new link and revokes prior unused links for the same email; an old link cannot be recovered from its digest. In-app notification links open the website from the mobile inbox, because staff administration is a web dashboard rather than a mobile-app module.

New staff create their account with a name and password when accepting. An existing Kali account using the one-time link must either be signed in as that account or enter its current password. A Google-verified account can accept its inbox invitation by signing in to the website with Google; this account-protected route needs no token or password entry. Thereafter staff open `/admin`, sign in with their password, or select **Continue with store account** after signing in to the storefront with Google. A direct role assignment (without an invite) is limited to an existing Google-verified account to prevent unverified email pre-claiming.

## Scope and revocation

Every admin API request reloads the current role and checks its permissions. Disabling staff, changing their role, removing a permission, or changing branch assignments takes effect for already-issued tokens on their next request. Staff need both source and destination branch assignments for transfers. Their branch list, inventory levels, and movement history are restricted to assigned branches. Online orders, catalog, customer care, and other non-inventory modules are **store-wide** if their role grants access; they are not per-branch views. The online stock/main branch must be assigned for product or variant creation and stock-changing catalog operations.

Built-in role templates are fixed. Owners can create and edit custom roles; a role with active staff cannot be disabled. Owners retain full access and cannot be converted into staff. Physical stock at a branch is not changed by editing a staff role.

An account that is already staff cannot be invited again. On the **Team** tab, owners can edit its role and branches, **Disable** staff access temporarily, or **Remove** staff access entirely. Removal revokes any pending invitations for that email and immediately blocks existing admin tokens, but leaves the Kali customer account and order history intact. After removal, a new invitation can be created if onboarding should start over.

## Verification

Run `cd backend; .\.venv\Scripts\python.exe -m pytest -q` on Windows, then `npm.cmd run build` at the repository root. The API test suite includes invite expiry, revocation, existing-account proof, immediate role revocation, default-deny route coverage, and assigned-branch restrictions.
