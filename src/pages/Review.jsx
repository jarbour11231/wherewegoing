import { useEffect, useState } from "react";
import { useToast } from "../components/Toast.jsx";
import { discardCapture, getPendingCaptures, keepCapture } from "../lib/api.js";
import { categoryEmoji, categoryLabel } from "../lib/format.js";

// Turn the invisible into the auditable: a lightweight keep/discard queue for the
// medium-confidence captures. A queue of 10 should clear in well under a minute.
export default function Review({ onChanged }) {
  const toast = useToast();
  const [queue, setQueue] = useState(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    setQueue(await getPendingCaptures());
  }
  useEffect(() => { load(); }, []);

  async function act(capture, keep) {
    setBusy(true);
    try {
      if (keep) {
        await keepCapture(capture.id);
        toast("Kept → added to pool");
      } else {
        await discardCapture(capture.id);
        toast("Discarded");
      }
      setQueue((q) => q.filter((c) => c.id !== capture.id));
      onChanged?.();
    } catch (err) {
      toast("Something went wrong");
      console.error(err);
    } finally { setBusy(false); }
  }

  if (queue === null) return <p className="py-10 text-center text-ink/40">Loading…</p>;
  if (queue.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="font-display text-xl">All clear 🎉</p>
        <p className="mt-1 text-ink/50">No captures waiting on you.</p>
      </div>
    );
  }

  const top = queue[0];
  return (
    <div className="py-2">
      <p className="mb-3 text-sm text-ink/50">{queue.length} possible saves — keep these?</p>
      <div className="rounded-2xl border border-ink/10 bg-white p-5 shadow-sm">
        <div className="text-xs uppercase tracking-wide text-ink/40">
          {categoryEmoji(top.suggested_category)} {categoryLabel(top.suggested_category)} ·{" "}
          {Math.round((top.confidence ?? 0) * 100)}% sure
        </div>
        <h3 className="mt-1 font-display text-2xl leading-tight">
          {top.suggested_entity || top.raw_text}
        </h3>
        {top.raw_text && top.suggested_entity && (
          <p className="mt-2 text-sm text-ink/60">“{top.raw_text}”</p>
        )}
        {top.context_note && (
          <p className="mt-2 text-xs text-ink/40">context: {top.context_note}</p>
        )}
      </div>

      <div className="mt-5 flex gap-3">
        <button
          onClick={() => act(top, false)}
          disabled={busy}
          className="flex-1 rounded-xl border border-ink/15 py-3 text-ink/70 disabled:opacity-50"
        >
          Discard
        </button>
        <button
          onClick={() => act(top, true)}
          disabled={busy}
          className="flex-1 rounded-xl bg-accent py-3 font-medium text-white disabled:opacity-50"
        >
          Keep
        </button>
      </div>
    </div>
  );
}
