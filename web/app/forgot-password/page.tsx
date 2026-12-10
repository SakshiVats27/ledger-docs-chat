"use client";

import Link from "next/link";
import { useState } from "react";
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
    <main className="flex min-h-full items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" className="font-serif text-2xl font-semibold tracking-tight">Ledger</Link>
        <h1 className="mt-8 font-serif text-3xl">Reset your password</h1>
        {sent ? (
          <>
            <p className="mt-4 rounded-md bg-green-50 px-3 py-3 text-sm text-green-800" role="status">{sent}</p>
            <p className="mt-4 text-sm text-ink-soft">The link works once and expires in 30 minutes. Check your spam folder if it doesn&apos;t arrive.</p>
          </>
        ) : (
          <>
            <p className="mt-2 text-sm text-ink-soft">Enter the email you signed up with and we&apos;ll send you a link to set a new password.</p>
            <form onSubmit={submit} className="mt-8 space-y-4">
              <div>
                <label className="label" htmlFor="email">Email</label>
                <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              {error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
              <button className="btn-primary w-full" disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button>
            </form>
          </>
        )}
        <p className="mt-6 text-sm text-ink-soft">
          Remembered it?{" "}
          <Link className="font-medium text-ink underline underline-offset-4" href="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
