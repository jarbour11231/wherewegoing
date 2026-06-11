import { useState } from "react";
import { supabase } from "../lib/supabase.js";

// Single-user private vault. Email + password (works for the seeded demo account)
// or a magic link. OAuth can be enabled in Supabase Auth and dropped in here.
export default function Auth() {
  const [email, setEmail] = useState("demo@tonight.app");
  const [password, setPassword] = useState("tonight-demo");
  const [mode, setMode] = useState("password");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "magic") {
        const { error } = await supabase.auth.signInWithOtp({ email });
        if (error) throw error;
        setMsg("Check your email for the magic link.");
      } else {
        let { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error && error.message?.includes("Invalid")) {
          // First run with a brand-new email: create the account.
          ({ error } = await supabase.auth.signUp({ email, password }));
        }
        if (error) throw error;
      }
    } catch (err) {
      setMsg(err.message ?? String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <h1 className="font-display text-4xl">Tonight</h1>
      <p className="mt-2 text-ink/60">
        Everything you've been told to try, in one place — and exactly 3 ideas when you ask.
      </p>

      <form onSubmit={submit} className="mt-8 space-y-3">
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-xl border border-ink/15 bg-white px-4 py-3"
        />
        {mode === "password" && (
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="password"
            className="w-full rounded-xl border border-ink/15 bg-white px-4 py-3"
          />
        )}
        <button
          disabled={busy}
          className="w-full rounded-xl bg-accent py-3 font-medium text-white disabled:opacity-50"
        >
          {busy ? "…" : mode === "magic" ? "Send magic link" : "Sign in"}
        </button>
      </form>

      <button
        onClick={() => setMode(mode === "magic" ? "password" : "magic")}
        className="mt-4 text-sm text-ink/50 underline"
      >
        {mode === "magic" ? "Use a password instead" : "Email me a magic link instead"}
      </button>

      {msg && <p className="mt-4 text-sm text-accent">{msg}</p>}
    </div>
  );
}
