"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { FormError, PasswordInput } from "@/components/AuthForm";
import { AuthShell } from "@/components/AuthShell";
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
    if (password !== confirm) return setError("The two passwords don't match.");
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
      <FormError>
        This reset link is incomplete.{" "}
        <Link className="underline" href="/forgot-password">Request a new one</Link>.
      </FormError>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <label className="label" htmlFor="password">New password</label>
        <PasswordInput id="password" value={password} onChange={setPassword} autoComplete="new-password" />
        <p className="mt-1.5 text-xs text-ink-500">At least 8 characters. You&apos;ll be signed out on other devices.</p>
      </div>
      <div>
        <label className="label" htmlFor="confirm">Confirm new password</label>
        <PasswordInput id="confirm" value={confirm} onChange={setConfirm} autoComplete="new-password" />
      </div>
      {error && (
        <FormError>
          {error}{" "}
          {/expired|invalid/i.test(error) && <Link className="underline" href="/forgot-password">Request a new link</Link>}
        </FormError>
      )}
      <button className="btn-primary w-full py-2.5" disabled={busy}>{busy ? "Saving…" : "Set new password"}</button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password">
      <Suspense fallback={<p className="text-sm text-ink-500">Loading…</p>}>
        <ResetForm />
      </Suspense>
    </AuthShell>
  );
}
