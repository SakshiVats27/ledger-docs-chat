"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api } from "@/lib/api";

function ResetForm() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await api("/auth/reset-password", { method: "POST", json: { token, password } });
      router.replace("/app");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        This reset link is incomplete. <Link className="underline" href="/forgot-password">Request a new one</Link>.
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-4">
      <div>
        <label className="label" htmlFor="password">New password</label>
        <input id="password" className="input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="mt-1 text-xs text-ink-faint">At least 8 characters. You&apos;ll be signed out everywhere else.</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm new password</label>
        <input id="confirm" className="input" type="password" autoComplete="new-password" minLength={8} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {error && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}{" "}
          {/expired|invalid/i.test(error) && <Link className="underline" href="/forgot-password">Request a new link</Link>}
        </p>
      )}
      <button className="btn-primary w-full" disabled={busy}>{busy ? "Saving…" : "Set new password"}</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" className="font-serif text-2xl font-semibold tracking-tight">Ledger</Link>
        <h1 className="mt-8 font-serif text-3xl">Choose a new password</h1>
        <Suspense fallback={<p className="mt-4 text-sm text-ink-faint">Loading…</p>}>
          <ResetForm />
        </Suspense>
      </div>
    </main>
  );
}
