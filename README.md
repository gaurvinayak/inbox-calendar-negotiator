# Inbox → Calendar Negotiator

Paste a scheduling email thread and each participant's availability and timezone; the app computes fairness-ranked meeting slots that work for everyone and drafts a reply plus a downloadable `.ics` invite. It runs fully offline with transparent overlap and timezone logic — no paid API required. A clearly-marked NLP/LLM stub is included as the upgrade path for smarter parsing.

## Screenshot

![Inbox-to-Calendar Negotiator screenshot](screenshot.png)

## Setup & Run

**No install, no build step required.**

Option A — open `index.html` directly in your browser.

Option B (recommended) — from this folder run `python -m http.server 8000` then open http://localhost:8000 (or use `npx serve`).

All data stays in your browser via localStorage — no account, no backend.

## Problem

Scheduling a meeting across multiple people and timezones is slow and error-prone. Each round-trip costs hours of latency and timezone math is the silent killer — people misread offsets, propose dead-of-night slots, and trigger more back-and-forth.

## Features

1. **Thread paste + parse** — Paste a raw email thread; a heuristic parser extracts participant names and mentioned times/dates to pre-fill the list.
2. **Participant manager** — Add/edit/remove participants, each with a name, UTC offset timezone, working-hours window, and weekends-off toggle.
3. **Meeting parameters** — Set duration (15–90 min), days to search ahead, and earliest/latest acceptable local times.
4. **Overlap engine + ranked slots** — Computes meeting slots where all participants are within their working hours, ranked by fairness + earliness. Fairness badge: Great / OK / Skewed.
5. **Interactive slot picker** — Each slot shows the time in every participant's local timezone with a fairness badge.
6. **Reply email drafter** — Generates a polished, editable reply email proposing the selected slot(s) with per-recipient local times. Copy to clipboard.
7. **`.ics` export** — Downloads a valid RFC 5545 `.ics` file (UTC `Z` timestamps) for import into any calendar app.
8. **localStorage persistence** — State restores on reload; Reset reseeds sample data.

## How It Works

### Timezone model
Each participant has a fixed UTC offset (e.g. `−4`, `+1`, `−7`). All computation happens in UTC minutes-since-midnight. A participant's local working window `[startLocal, endLocal]` converts to UTC by subtracting the offset: `startUTC = startLocal − offset`. DST is out of scope (see Limitations).

### Slot generation
For each date in the search range, the engine:
1. Converts each participant's working window to UTC intervals, handling day-boundary wrap-around.
2. Intersects all participants' UTC intervals via a sweep algorithm.
3. Slices the free overlap into 30-minute-granularity candidate start times.
4. Filters by per-participant earliest/latest local hour preferences.

### Fairness scoring
Each candidate slot is scored by how "comfortable" it is for every participant (comfort peaks 9–11am and 2–4pm, degrades toward working-hour edges). The worst-off participant's discomfort drives the score (minimax approach). Composite rank = `0.6 × fairness + 0.4 × earliness`.

### Email-thread parsing
`parser.js` uses regex heuristics to extract names from `From:/To:/Cc:` headers, greeting lines ("Hi Aisha,"), and sign-offs. Times are matched by patterns like `3pm`, `Tuesday`, `next week`, `morning`. An `llmParseStub()` function documents where a real NLP/LLM integration would go (clearly commented, intentionally unimplemented to stay offline and key-free).

### `.ics` generation
Built manually per RFC 5545: `BEGIN:VCALENDAR` / `VEVENT`, `DTSTART`/`DTEND` in UTC `Z` form, per-participant `ATTENDEE` lines, correct CRLF line endings, and 75-octet line folding. Downloaded via `Blob` + object URL.

## File Structure

```
index.html      — App shell: three zones A/B/C, semantic markup, script tags
styles.css      — Design tokens (CSS custom properties), layout, responsive, dark mode
app.js          — App state, DOM rendering, event wiring, localStorage glue
scheduler.js    — Timezone math, interval intersection, slot ranking, fairness scoring
parser.js       — Email-thread heuristics: name/time extraction + LLM stub
ics.js          — RFC 5545 .ics builder + Blob download
email.js        — Reply-email draft templating with local-time rendering
sample-data.js  — Preloaded 3-participant demo (Sam/NY, Aisha/London, Diego/SF)
```

## Limitations

- **No DST support** — UTC offsets are fixed; Daylight Saving Time transitions are not modeled. Use the correct current offset for your timezone (e.g. New York in summer = UTC−4, in winter = UTC−5). A stretch goal is to use `Intl.DateTimeFormat` with IANA zone names.
- **Heuristic parsing only** — Name/time extraction is regex-based and will miss complex phrasings. LLM integration is stubbed but unimplemented.
- **No per-participant busy blocks** — Only working-hours windows are modeled; existing calendar events are not considered.
- **30-minute slot granularity** — Candidates are generated every 30 minutes only.
- **Single `.ics` download** — Downloads the first selected slot only (multi-slot `.ics` is a stretch goal).

## Roadmap

- DST-aware timezones via `Intl.DateTimeFormat` with IANA names
- Live LLM/NLP parsing (BYO API key, optional, offline by default)
- Multi-slot offer in reply + one-click `.ics` per option
- Per-participant busy blocks (paste FreeBusy)
- Round-robin fairness memory across a series of meetings
- Shareable state link (encode state in URL hash)
- `mailto:` / Gmail deep-link for the drafted reply
- Drag-to-adjust working hours on a 24h visual timeline

## License

MIT — free to use, modify, and distribute.
