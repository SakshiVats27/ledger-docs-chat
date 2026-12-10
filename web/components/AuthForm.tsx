"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { AuthShell } from "./AuthShell";
import { Icon } from "./Icon";

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-11"
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        minLength={8}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-lg text-ink-300 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mark-strong"
        aria-label={show ? "Hide password" : "Show password"}
      >
        <Icon name={show ? "eyeOff" : "eye"} className="h-4 w-4" />
      </button>
    </div>
  );
}

export function FormError({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-lg bg-danger-soft px-3 py-2.5 text-sm text-danger" role="alert">
      <Icon name="warning" className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSignup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/auth/${mode}`, { method: "POST", json: { email, password } });
      router.replace("/app");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={isSignup ? "Create your account" : "Welcome back"}
      subtitle={
        isSignup
          ? "Free to start. Your documents are visible only to you, and you can delete them at any time."
          : "Sign in to ask questions about your documents."
      }
    >
      <form onSubmit={submit} className="space-y-5">
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <div className="flex items-baseline justify-between">
            <label className="label" htmlFor="password">Password</label>
            {!isSignup && (
              <Link className="text-sm text-ink-500 underline-offset-4 hover:text-ink hover:underline" href="/forgot-password">
                Forgot password?
              </Link>
            )}
          </div>
          <PasswordInput id="password" value={password} onChange={setPassword} autoComplete={isSignup ? "new-password" : "current-password"} />
          {isSignup && <p className="mt-1.5 text-xs text-ink-500">At least 8 characters.</p>}
        </div>
        {error && <FormError>{error}</FormError>}
        <button className="btn-primary w-full py-2.5" disabled={busy}>
          {busy ? "Please wait…" : isSignup ? "Create account" : "Sign in"}
        </button>
      </form>
      <p className="mt-8 text-sm text-ink-500">
        {isSignup ? "Already have an account? " : "New to Ledger? "}
        <Link className="font-medium text-ink underline underline-offset-4" href={isSignup ? "/login" : "/signup"}>
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </AuthShell>
  );
}
