import { useCallback, useEffect, useState } from "react";
import { recommend } from "../lib/api.js";
import RecCard from "../components/RecCard.jsx";

// The "Tonight" surface: pre-runs a context-aware query on load (time + location),
// renders 3 cards with no typing. The answer is the whole interface.
export default function Tonight({ onGoAsk }) {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(true);
  const [shown, setShown] = useState([]);

  const run = useCallback(async (exclude = []) => {
    setBusy(true);
    try {
      const res = await recommend({ mode: "tonight", exclude_ids: exclude });
      setResult(res);
      setShown((prev) => [...prev, ...res.cards.map((c) => c.item.id)]);
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { run([]); }, [run]);

  const greeting = greetingForNow();

  return (
    <div className="py-2">
      <div className="mb-4">
        <h2 className="font-display text-2xl">{greeting}</h2>
        <p className="text-ink/50">Three ideas from your pool, tuned to right now.</p>
      </div>

      {busy && !result && <p className="py-10 text-center text-ink/40">Reading the moment…</p>}

      {result && (
        <div className="space-y-3">
          {result.note && (
            <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink/70">{result.note}</p>
          )}
          {result.cards.map((card) => (
            <RecCard key={card.item.id} card={card} />
          ))}

          {result.cards.length > 0 && (
            <button
              onClick={() => run(shown)}
              disabled={busy}
              className="w-full rounded-xl border border-ink/15 py-3 text-ink/70 disabled:opacity-50"
            >
              Show me something else
            </button>
          )}
          <button onClick={onGoAsk} className="w-full py-2 text-center text-sm text-accent underline">
            Ask for something specific
          </button>
        </div>
      )}
    </div>
  );
}

function greetingForNow() {
  const h = new Date().getHours();
  if (h < 12) return "Morning.";
  if (h < 17) return "This afternoon?";
  if (h < 21) return "Tonight?";
  return "Late one?";
}
