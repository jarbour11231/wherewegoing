import { useState } from "react";
import { categoryEmoji, categoryLabel, priceLabel, SLOT_META } from "../lib/format.js";
import { sendFeedback } from "../lib/api.js";

// The answer is the whole interface: one card = one explained pick + feedback.
export default function RecCard({ card }) {
  const { item, why, slot } = card;
  const [feedback, setFeedback] = useState(null);

  async function react(action, label) {
    setFeedback(label);
    await sendFeedback(item.id, action);
  }

  return (
    <div className="rounded-2xl border border-ink/10 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wide text-accent">
          {SLOT_META[slot]?.label ?? slot}
        </span>
        <span className="text-xs text-ink/50">
          {categoryEmoji(item.category)} {categoryLabel(item.category)}
        </span>
      </div>

      <h3 className="mt-1 font-display text-xl leading-tight">{item.name}</h3>
      <p className="mt-1 text-sm text-ink/70">{why}</p>

      <div className="mt-2 flex flex-wrap gap-2 text-xs text-ink/60">
        {item.address && <span>📍 {item.address}</span>}
        {priceLabel(item.price_tier) && <span>{priceLabel(item.price_tier)}</span>}
        {item.endorsement_count > 1 && <span>· {item.endorsement_count} recs</span>}
        {item.visited && <span>· you've been</span>}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => react("went_loved", "Loved it 💛")}
          className="rounded-full border border-ink/15 px-3 py-1 text-sm hover:bg-paper"
        >
          We went 💛
        </button>
        <button
          onClick={() => react("dismissed", "Not tonight")}
          className="rounded-full border border-ink/15 px-3 py-1 text-sm hover:bg-paper"
        >
          Not tonight
        </button>
        {item.link && (
          <a
            href={item.link}
            target="_blank"
            rel="noreferrer"
            className="ml-auto text-sm text-accent underline"
          >
            Open
          </a>
        )}
      </div>
      {feedback && <p className="mt-2 text-xs text-ink/50">{feedback} — noted.</p>}
    </div>
  );
}
