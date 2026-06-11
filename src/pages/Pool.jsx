import { useEffect, useMemo, useState } from "react";
import { getPool } from "../lib/api.js";
import { categoryEmoji, categoryLabel, priceLabel } from "../lib/format.js";

const FILTERS = [
  { id: "", label: "All" },
  { id: "restaurant", label: "Eat" },
  { id: "movie", label: "Watch" },
  { id: "event", label: "Events" },
  { id: "date_idea", label: "Dates" },
];

export default function Pool() {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    getPool({ category: filter || undefined }).then(setItems);
  }, [filter]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => i.name.toLowerCase().includes(q));
  }, [items, search]);

  return (
    <div className="py-2">
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search your pool…"
        className="mb-3 w-full rounded-xl border border-ink/15 bg-white px-4 py-2.5"
      />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`whitespace-nowrap rounded-full px-3 py-1 text-sm ${
              filter === f.id ? "bg-ink text-paper" : "border border-ink/15 text-ink/60"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-ink/40">Nothing here yet.</p>
      ) : (
        <ul className="space-y-2">
          {visible.map((item) => (
            <li key={item.id} className="rounded-xl border border-ink/10 bg-white p-3">
              <div className="flex items-start justify-between">
                <div>
                  <h3 className="font-display text-lg leading-tight">
                    {item.name}{" "}
                    {item.visited && <span className="text-xs text-ink/40">· been</span>}
                  </h3>
                  <div className="mt-0.5 text-xs text-ink/50">
                    {categoryEmoji(item.category)} {categoryLabel(item.category)}
                    {item.address && ` · ${item.address}`}
                    {priceLabel(item.price_tier) && ` · ${priceLabel(item.price_tier)}`}
                  </div>
                </div>
                {item.endorsement_count > 0 && (
                  <span className="shrink-0 rounded-full bg-paper px-2 py-0.5 text-xs text-ink/60">
                    {item.endorsement_count} rec{item.endorsement_count > 1 ? "s" : ""}
                  </span>
                )}
              </div>
              {item.provenance.length > 0 && (
                <p className="mt-1 text-xs text-ink/40">
                  from {[...new Set(item.provenance)].join(", ")}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
