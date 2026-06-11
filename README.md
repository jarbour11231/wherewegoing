# Tonight — personal "what should I do?" vault

Tonight captures the restaurants / movies / events / date-ideas you discover across
messy sources into **one trusted pool**, then recommends **exactly 3** options tuned
to the moment — drawn only from what you've saved.

This is the MVP of the **capture → enrich → recall** loop. Feature breadth is *not*
the goal; the loop working end-to-end is.

```
capture (manual · link · WhatsApp export · screenshot)
   └─► classify (Haiku) ─► review queue (swipe) ─► enrich (Places/TMDB, dedupe+endorse)
         └─────────────────────────► pool ─► recall: NL ask → 3 explained cards
                                              └─► Tonight home (context query on load)
```

## Architecture

| Layer | Tech |
|---|---|
| Frontend | React + Vite + Tailwind (mobile-first) — `src/` |
| DB / Auth / Storage / Functions | Supabase — `supabase/` |
| Classification (high volume) | Anthropic `claude-haiku-4-5` |
| Extraction / OCR / recommendation `why` | Anthropic `claude-sonnet-4-6` |
| Enrichment | Google Places (restaurants/events) · TMDB (movies) |

**All Anthropic / Places / TMDB calls happen inside Edge Functions.** The client only
ever calls Edge Functions and the Supabase data API — keys are never shipped to the browser.

### The data model (the important part)

The split between **`items`** (the canonical thing) and **`endorsements`** (who recommended
it) is what makes "3 friends recommended this" and dedupe-by-merge trivial. One place
captured twice becomes **one item with two endorsements**, never two rows.

See `supabase/migrations/0001_init.sql` for the full schema, RLS, and indexes.

## The recommendation engine (not a black box)

`supabase/functions/recommend/` implements it explicitly:

1. **Parse intent** (Sonnet) → category, budget, company, mood, novelty, radius.
2. **Hard filters in code** — open-now, in-range, in-budget, not-expired. Prune the impossible.
3. **Score in code** — deterministic `context + trust + novelty`, debuggable.
4. **Portfolio of 3** — one safe-favorite, one novel-but-trusted, one wildcard.
5. **Explain** (Sonnet) — one-line `why` per pick from the actual signals used.
6. **Honest when thin** — fewer than 3 eligible → return what exists + a note. Never pad with web results.

## Run it

### Prerequisites
- Node 18+, the [Supabase CLI](https://supabase.com/docs/guides/cli), Docker (for local Supabase).

### 1. Configure secrets
```bash
cp .env.example .env            # frontend (Vite) vars
# Edge Function secrets are set separately (never shipped to client):
cp supabase/functions/.env.example supabase/functions/.env
```
Fill in what you have. **Every external key is optional** — without a key the relevant
function falls back to a heuristic so the seeded loop still demos. With keys, you get real
enrichment and real LLM classification.

| Secret | Used by | Without it |
|---|---|---|
| `ANTHROPIC_API_KEY` | classify, ocr, enrich, recommend | keyword heuristics |
| `GOOGLE_PLACES_API_KEY` | enrich | text-only item, no geo |
| `TMDB_API_KEY` | enrich (movies) | text-only item |

### 2. Start Supabase + apply schema + seed
```bash
supabase start
supabase db reset          # applies migrations/0001_init.sql then seed.sql
supabase functions serve   # serves all Edge Functions locally
```
`supabase db reset` seeds a non-empty, already-enriched pool plus a sample WhatsApp export,
so a fresh user can demo the whole loop immediately.

### 3. Frontend
```bash
npm install
npm run dev
```

### 4. Walk the loop
1. Sign in (magic link / OAuth via Supabase Auth).
2. **Onboarding** → seed the pool (the sample export + a couple of manual saves) in < 3 min.
3. **Capture** → paste the WhatsApp `.txt`, watch candidates appear.
4. **Review** → swipe keep/discard; kept items enrich + dedupe into the pool.
5. **Pool** → browse, filter, see provenance + endorsement counts.
6. **Ask** → "date night, walkable, something new" → 3 explained cards → thumbs / "we went".
7. **Tonight** → open the home tab → 3 context-aware cards with no typing.

## Tests
```bash
npm test                 # classifier fixtures + engine scoring + whatsapp parser
```
See `tests/` — the classifier is tested over rec/query/logistics/chatter/implicit fixtures,
the engine over filter/score/portfolio behaviour, and the parser over real export quirks.

## What is deliberately NOT here (out of scope for the MVP)
Native app · share extension · widgets · Siri · social (friends' saves, group decisions,
shared lists) · real-time WhatsApp/IG/TikTok ingestion · email-forwarding infra · browser
extension. See the product design doc for the rationale (platform ToS + loop-first focus).
