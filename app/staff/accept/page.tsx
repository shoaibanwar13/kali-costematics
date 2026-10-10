"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { API_BASE } from "../../lib/api";
import { setToken } from "../../admin/lib/adminApi";
import { Button, FormError, Loading, TextInput } from "../../admin/ui/kit";

type InviteInfo = { email: string; role: string; branches: { id: number; name: string }[]; existing_account: boolean; expires_at: string };

async function post<T>(path: string, body: object, bearer?: string | null): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.detail === "string" ? data.detail : "This invitation could not be used.");
  return data as T;
}

export default function AcceptStaffInvite() {
  const tokenRef = useRef("");
  const inviteIdRef = useRef<number | null>(null);
  const [info, setInfo] = useState<InviteInfo | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const raw = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token") ?? "";
    const inviteId = Number(new URLSearchParams(window.location.search).get("invite"));
    tokenRef.current = raw;
    inviteIdRef.current = Number.isInteger(inviteId) && inviteId > 0 ? inviteId : null;
    Promise.resolve().then(() => {
      if (inviteIdRef.current) {
        const shopperToken = window.localStorage.getItem("kali.token");
        if (!shopperToken) throw new Error("Sign in to the Kali store with the invited Google account first.");
        return post<InviteInfo>("/staff/invitations/inspect-account", { invite_id: inviteIdRef.current }, shopperToken);
      }
      if (!raw) throw new Error("The invitation link is missing its one-time token.");
      return post<InviteInfo>("/staff/invitations/inspect", { token: raw });
    }).then(setInfo)
      .catch((failure: Error) => setError(failure.message));
  }, []);

  const accept = async (event: FormEvent) => {
    event.preventDefault();
    if (!info || (!tokenRef.current && !inviteIdRef.current)) return;
    setBusy(true); setError("");
    try {
      const shopperToken = window.localStorage.getItem("kali.token");
      const result = inviteIdRef.current
        ? await post<{ access_token: string }>("/staff/invitations/accept-account", { invite_id: inviteIdRef.current }, shopperToken)
        : await post<{ access_token: string }>("/staff/invitations/accept",
            { token: tokenRef.current, ...(info.existing_account ? {} : { name: name.trim() }), password }, shopperToken);
      setToken(result.access_token);
      window.history.replaceState(null, "", "/staff/accept");
      window.location.assign("/admin");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Invitation acceptance failed.");
    } finally {
      setBusy(false);
    }
  };

  return <main className="adm-signin"><div className="adm-signin-card">
    <p className="adm-wordmark">KALI <span>ADMIN</span></p>
    <h1>Join the Kali team</h1>
    {!info && !error && <Loading label="Checking your invitation" />}
    {info && <>
      <p className="adm-muted">This invitation is for <strong>{info.email}</strong>.</p>
      <p className="adm-muted">Role: {info.role}<br />Branches: {info.branches.map((branch) => branch.name).join(", ")}</p>
      <form onSubmit={accept} className="adm-form">
        {!inviteIdRef.current && <>
          {!info.existing_account && <TextInput label="Your name" value={name} required minLength={2} maxLength={120} onChange={(event) => setName(event.target.value)} />}
          <TextInput label={info.existing_account ? "Current password (optional if signed in with Google)" : "Choose a password"}
            type="password" value={password} required={!info.existing_account} minLength={info.existing_account ? undefined : 8} maxLength={128}
            onChange={(event) => setPassword(event.target.value)} />
          {info.existing_account && <p className="adm-muted">Already signed in to the store with this email? You can leave the password blank. Otherwise enter your existing password. For a Google-only account, <Link href="/account/login" target="_blank">sign in with Google in another tab</Link>, then return here.</p>}
        </>}
        {inviteIdRef.current && <p className="adm-muted">Your verified Kali account will receive the assigned staff access. After accepting, you will open the admin dashboard.</p>}
        <FormError message={error} />
        <Button type="submit" variant="primary" busy={busy} className="adm-btn--block">Accept invitation</Button>
      </form>
    </>}
    {!info && error && <><FormError message={error} />{inviteIdRef.current
      ? <Link href={`/account/login?next=${encodeURIComponent(`/staff/accept?invite=${inviteIdRef.current}`)}`}>Sign in with the invited account</Link>
      : <Link href="/">Back to store</Link>}</>}
  </div></main>;
}
