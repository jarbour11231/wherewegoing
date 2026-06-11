import { useState } from "react";
import { captureManual, captureWhatsApp } from "../lib/api.js";

// Spend the visibility budget once, up front, to buy invisibility after: a single
// guided seed so a new user reaches a non-empty pool in well under ~3 minutes.
const SAMPLE = `[1/12/26, 18:04:02] Maya: anyone know a good thai spot near downtown?
[1/12/26, 18:07:19] Dev: Lan Larb on Mott St is incredible, go. their crispy rice is unreal
[1/12/26, 18:09:30] Sam: also the new place on State St — Saffron — opened last month, my coworker won't shut up about it
[1/12/26, 18:40:55] Dev: if anyone wants a movie night, Dune Part Two is finally streaming and it holds up
[1/12/26, 19:02:18] Sam: the night market popup is this friday only at the seaport, supposed to be amazing`;

export default function Onboarding({ onDone }) {
  const [paste, setPaste] = useState("");
  const [manual, setManual] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);

  async function seed() {
    setBusy(true);
    setStatus("Reading your recs…");
    try {
      let any = false;
      if (paste.trim()) {
        const res = await captureWhatsApp(paste.trim(), "Imported WhatsApp group");
        any = any || res.created > 0;
      }
      if (manual.trim()) {
        for (const line of manual.split("\n").map((l) => l.trim()).filter(Boolean)) {
          await captureManual({ text: line });
        }
        any = true;
      }
      if (!any) { setStatus("Add at least one rec to get started."); setBusy(false); return; }
      setStatus("Enriching…");
      // Give async enrichment a beat before we drop into the app.
      setTimeout(onDone, 1200);
    } catch (err) {
      setStatus(err.message ?? String(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-md px-6 py-10">
      <h1 className="font-display text-3xl">Let's fill your pool</h1>
      <p className="mt-2 text-ink/60">
        Tonight only ever recommends from <em>your</em> saved spots — so let's seed a few. Two minutes, tops.
      </p>

      <div className="mt-8">
        <label className="font-display text-lg">Paste a WhatsApp chat export</label>
        <p className="mb-2 text-sm text-ink/50">In WhatsApp: ⋮ → More → Export Chat → paste here.</p>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={5}
          placeholder="[1/12/26, 18:07] Dev: Lan Larb is incredible, go…"
          className="w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-sm"
        />
        <button onClick={() => setPaste(SAMPLE)} className="mt-1 text-xs text-accent underline">
          Use a sample to try it
        </button>
      </div>

      <div className="mt-6">
        <label className="font-display text-lg">…or just type a few (one per line)</label>
        <textarea
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          rows={3}
          placeholder={"Tatiana — date night splurge\nBrooklyn Heights promenade sunset walk"}
          className="mt-2 w-full rounded-xl border border-ink/15 bg-white px-4 py-3 text-sm"
        />
      </div>

      <button
        onClick={seed}
        disabled={busy}
        className="mt-8 w-full rounded-xl bg-accent py-3 font-medium text-white disabled:opacity-50"
      >
        {busy ? "Building your pool…" : "Build my pool"}
      </button>
      {status && <p className="mt-3 text-center text-sm text-ink/60">{status}</p>}
    </div>
  );
}
