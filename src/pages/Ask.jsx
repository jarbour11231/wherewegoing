import { useState } from "react";
import { recommend } from "../lib/api.js";
import RecCard from "../components/RecCard.jsx";

const SUGGESTIONS = [
  "date night, walkable, something new",
  "cheap eats with friends tonight",
  "cozy solo movie",
];

export default function Ask() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState([]);

  async function run(q, exclude = []) {
    setBusy(true);
    try {
      const res = await recommend({ query: q, mode: "ask", exclude_ids: exclude });
      setResult(res);
      setShown(res.cards.map((c) => c.item.id));
    } finally { setBusy(false); }
  }

  function ask(e) {
    e?.preventDefault();
    if (!query.trim()) return;
    setShown([]);
    run(query.trim());
  }

  return (
    <div className="py-2">
      <form onSubmit={ask} className="flex gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What should I do tonight?"
          className="flex-1 rounded-xl border border-ink/15 bg-white px-4 py-3"
        />
        <button disabled={busy} className="rounded-xl bg-accent px-5 font-medium text-white disabled:opacity-50">
          Ask
        </button>
      </form>

      {!result && (
        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              onClick={() => { setQuery(s); run(s); }}
              className="rounded-full border border-ink/15 px-3 py-1 text-sm text-ink/60"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {busy && <p className="py-8 text-center text-ink/40">Thinking…</p>}

      {result && !busy && (
        <div className="mt-5 space-y-3">
          {result.note && (
            <p className="rounded-xl bg-paper px-4 py-3 text-sm text-ink/70">{result.note}</p>
          )}
          {result.cards.map((card) => (
            <RecCard key={card.item.id} card={card} />
          ))}
          {result.cards.length > 0 && (
            <button
              onClick={() => run(query || "what should I do tonight?", shown)}
              disabled={busy}
              className="w-full rounded-xl border border-ink/15 py-3 text-ink/70"
            >
              Show me something else
            </button>
          )}
        </div>
      )}
    </div>
  );
}
