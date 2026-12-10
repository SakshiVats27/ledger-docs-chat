"use client";

import Link from "next/link";
import { useState } from "react";
import { FormError } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
import { Icon } from "@/components/Icon";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ message: string }>("/auth/forgot-password", { method: "POST", json: { email } });
      setSent(r.message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={sent ? "Check your email" : "Reset your password"}
      subtitle={sent ? undefined : "Enter the email you signed up with and we'll send you a link to choose a new password."}
    >
      {sent ? (
        <div className="space-y-4">
          <p className="flex gap-2 rounded-lg bg-verified-soft px-3 py-3 text-sm text-verified" role="status">
            <Icon name="checkCircle" className="mt-0.5 h-4 w-4 shrink-0" />
            {sent}
          </p>
          <p className="text-sm leading-relaxed text-ink-500">
            The link works once and expires in 30 minutes. If it doesn&apos;t arrive, check your spam folder or{" "}
            <button className="font-medium text-ink underline underline-offset-4" onClick={() => setSent(null)}>
              send it again
            </button>
            .
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-5">
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {error && <FormError>{error}</FormError>}
          <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
        </form>
      )}
      <p className="mt-8 text-sm text-ink-500">
        Remembered it?{" "}
        <Link className="font-medium text-ink underline underline-offset-4" href="/login">Sign in</Link>
      </p>
    </AuthShell>
  );
}
