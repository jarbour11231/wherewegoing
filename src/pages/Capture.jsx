import { useState } from "react";
import { useToast } from "../components/Toast.jsx";
import {
  captureLink, captureManual, captureScreenshot, captureWhatsApp,
} from "../lib/api.js";

// Zero decisions at save time: one action per source, resolved async.
export default function Capture({ onChanged, onGoReview }) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [category, setCategory] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  async function saveManual() {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await captureManual({ text: text.trim(), category: category || null });
      setText(""); setCategory("");
      toast("Saved ✓");
      onChanged?.();
    } finally { setBusy(false); }
  }

  async function saveLink() {
    if (!url.trim()) return;
    setBusy(true);
    try {
      await captureLink({ url: url.trim() });
      setUrl("");
      toast("Link saved ✓");
      onChanged?.();
    } finally { setBusy(false); }
  }

  async function onWhatsApp(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const content = await file.text();
      const res = await captureWhatsApp(content, "Imported WhatsApp group");
      toast(`Found ${res.created} possible saves`);
      onChanged?.();
      if (res.review > 0) onGoReview?.();
    } catch (err) {
      toast("Import failed");
      console.error(err);
    } finally { setBusy(false); e.target.value = ""; }
  }

  async function onScreenshot(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await captureScreenshot(file);
      toast("Screenshot captured ✓");
      onChanged?.();
      onGoReview?.();
    } catch (err) {
      toast("Upload failed");
      console.error(err);
    } finally { setBusy(false); e.target.value = ""; }
  }

  return (
    <div className="space-y-6 py-2">
      <Section title="Add a spot" hint="Heard about somewhere? Drop it in — we'll resolve it later.">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="e.g. Lan Larb — the thai place Dev raved about"
          className="w-full rounded-xl border border-ink/15 bg-white px-4 py-3"
        />
        <div className="mt-2 flex gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm"
          >
            <option value="">Auto</option>
            <option value="restaurant">Restaurant</option>
            <option value="movie">Movie</option>
            <option value="event">Event</option>
            <option value="date_idea">Date idea</option>
          </select>
          <button
            onClick={saveManual}
            disabled={busy}
            className="ml-auto rounded-xl bg-accent px-5 py-2 font-medium text-white disabled:opacity-50"
          >
            Save
          </button>
        </div>
      </Section>

      <Section title="Paste a link" hint="A Reel, a map pin, an article.">
        <div className="flex gap-2">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="flex-1 rounded-xl border border-ink/15 bg-white px-4 py-3"
          />
          <button onClick={saveLink} disabled={busy} className="rounded-xl bg-ink px-4 py-2 text-white disabled:opacity-50">
            Add
          </button>
        </div>
      </Section>

      <Section title="Import a WhatsApp chat" hint="Export Chat → upload the .txt. We pull out the real recs.">
        <FileButton accept=".txt" label="Choose export .txt" onChange={onWhatsApp} disabled={busy} />
      </Section>

      <Section title="Upload a screenshot" hint="We OCR it and pull out the place.">
        <FileButton accept="image/*" label="Choose screenshot" onChange={onScreenshot} disabled={busy} />
      </Section>
    </div>
  );
}

function Section({ title, hint, children }) {
  return (
    <section>
      <h2 className="font-display text-lg">{title}</h2>
      {hint && <p className="mb-2 text-sm text-ink/50">{hint}</p>}
      {children}
    </section>
  );
}

function FileButton({ accept, label, onChange, disabled }) {
  return (
    <label className="inline-flex cursor-pointer items-center rounded-xl border border-dashed border-ink/30 px-4 py-3 text-sm text-ink/70">
      {label}
      <input type="file" accept={accept} onChange={onChange} disabled={disabled} className="hidden" />
    </label>
  );
}
