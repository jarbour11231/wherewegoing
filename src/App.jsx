import { useEffect, useState, useCallback } from "react";
import { supabase } from "./lib/supabase.js";
import { pendingCount as fetchPendingCount, getPool } from "./lib/api.js";
import { ToastProvider } from "./components/Toast.jsx";
import BottomNav from "./components/BottomNav.jsx";
import Auth from "./pages/Auth.jsx";
import Onboarding from "./pages/Onboarding.jsx";
import Tonight from "./pages/Tonight.jsx";
import Ask from "./pages/Ask.jsx";
import Capture from "./pages/Capture.jsx";
import Review from "./pages/Review.jsx";
import Pool from "./pages/Pool.jsx";

export default function App() {
  const [session, setSession] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("tonight");
  const [pending, setPending] = useState(0);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const refresh = useCallback(async () => {
    if (!session) return;
    setPending(await fetchPendingCount());
    const pool = await getPool();
    setNeedsOnboarding(pool.length === 0);
  }, [session]);

  useEffect(() => { refresh(); }, [refresh]);

  if (!ready) return <Splash />;
  if (!session) return <Auth />;

  return (
    <ToastProvider>
      {needsOnboarding ? (
        <Onboarding onDone={() => { setNeedsOnboarding(false); setTab("tonight"); refresh(); }} />
      ) : (
        <div className="mx-auto min-h-screen max-w-md pb-20">
          <Header onSignOut={() => supabase.auth.signOut()} />
          <main className="px-4">
            {tab === "tonight" && <Tonight onGoAsk={() => setTab("ask")} />}
            {tab === "ask" && <Ask />}
            {tab === "capture" && <Capture onChanged={refresh} onGoReview={() => setTab("review")} />}
            {tab === "review" && <Review onChanged={refresh} />}
            {tab === "pool" && <Pool />}
          </main>
          <BottomNav current={tab} onChange={setTab} pendingCount={pending} />
        </div>
      )}
    </ToastProvider>
  );
}

function Header({ onSignOut }) {
  return (
    <header className="flex items-center justify-between px-4 pt-6 pb-3">
      <h1 className="font-display text-2xl">Tonight</h1>
      <button onClick={onSignOut} className="text-xs text-ink/40">Sign out</button>
    </header>
  );
}

function Splash() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <span className="font-display text-2xl text-ink/40">Tonight…</span>
    </div>
  );
}
