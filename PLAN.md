# Inbox-to-Calendar Negotiator — Implementation Plan

A self-contained static web app that turns a tangled scheduling email thread into ranked meeting slots, a ready-to-send reply, and a downloadable `.ics` calendar file — instantly, offline, with zero paid APIs and zero build step.

---

## 1. Problem & Value

Scheduling a meeting across multiple people and timezones is a slow, error-prone ritual: "Does Tuesday 3pm work for you?" → "That's my evening, how about Wednesday?" → "Wednesday I'm out, Thursday morning your time?" Each round trip costs hours of latency and burns attention. Timezone math is the silent killer — people misread offsets, propose dead-of-night slots, and trigger more back-and-forth.

**Value proposition:** Paste the thread and each person's working hours + timezone once. The tool does the timezone arithmetic, intersects everyone's availability, and surfaces the best slots ranked by fairness and earliness. It then writes the reply email for you and emits a standards-compliant `.ics` file you can import or attach. What was a multi-day negotiation collapses into one paste-and-pick.

**Why it wins:**
- Removes timezone cognitive load entirely (the #1 source of scheduling errors).
- Optimizes for *fairness* — nobody is consistently forced into early-morning/late-night slots.
- Fully offline and private — the email thread never leaves the browser. A strong selling point for execs and recruiters handling sensitive scheduling.
- Instant: no signup, no install, no API latency.

---

## 2. Target User

- **Recruiters** coordinating candidate ↔ panel interviews across cities/countries.
- **Founders / executives** juggling investor, partner, and team calls across continents.
- **Busy professionals & EAs** who live in their inbox and schedule on others' behalf.

Shared traits: high email volume, frequent cross-timezone coordination, low tolerance for tooling friction, and (often) privacy sensitivity that makes pasting threads into a cloud SaaS undesirable.

---

## 3. MVP Features (7)

1. **Thread paste + parse.** A textarea accepts a raw email thread. A heuristic parser extracts candidate participant names and any explicitly mentioned times/dates to pre-fill the participant list and surface "mentioned constraints."
2. **Participant manager.** Add/edit/remove participants. Each has: name, timezone (UTC offset, from a dropdown), working-hours window (start/end, e.g. 09:00–17:00), and optional per-day blackout toggles (weekends off by default).
3. **Meeting parameters.** Set meeting duration (15/30/45/60/90 min), date range to search (default: next 7 business days), and earliest/latest acceptable times.
4. **Overlap engine + ranked slots.** Computes meeting slots where *all* participants are inside their working hours, ranks them by fairness + earliest, and lists the top N with a per-person local-time breakdown.
5. **Interactive slot picker.** A clean, responsive list/grid of proposed slots. Each shows the slot in every participant's local time and a fairness badge. User picks one (or several to offer as options).
6. **Reply email drafter.** Generates a polished, editable reply email proposing the selected slot(s), automatically rendering each time in recipients' local zones. Copy-to-clipboard.
7. **`.ics` export.** Generates and downloads a valid RFC 5545 `.ics` file (in UTC with `VTIMEZONE`-free UTC `Z` timestamps) for the chosen slot, with title, attendees, and duration.

Plus a cross-cutting requirement: **localStorage persistence** of participants, last thread, and settings so the app restores state on reload; and a **sample-data preload** so it works on first open.

---

## 4. UX Flow (Screen-by-Screen)

Single page, three logical zones laid out top-to-bottom on mobile and as a two-column workspace on desktop (inputs left, results right).

**Screen / Zone A — Inbox (Input)**
- Header with app name, a "Load sample" button, and a "Reset" button.
- **Thread textarea** ("Paste the scheduling email thread here"). Below it a "Parse thread" button.
- After parsing: a dismissible **"Detected" panel** listing names the parser found (each with an "Add as participant" chip) and any mentioned times/dates.

**Zone B — Participants & Parameters**
- **Participant cards** (stacked, responsive grid). Each card: name field, timezone dropdown (label like `New York (UTC−4)`), working-hours start/end time pickers, weekend toggle. A remove (✕) button. An "+ Add participant" card at the end.
- **Meeting parameters bar:** duration select, date-range pickers, earliest/latest-time sliders or selects.
- A primary **"Find slots"** button.

**Zone C — Results**
- **Ranked slot list** (the slot picker). Each row/card: the date, the slot's time shown per participant (`You 2:00pm · Aisha 7:00pm · Diego 11:00am`), a **fairness badge** (Great / OK / Skewed), and a select control (checkbox to offer multiple, or radio for a single pick).
- Empty state when no overlap exists: a helpful message suggesting loosening constraints (widen hours, allow weekends, extend range), with the tightest binding constraint called out.
- **Action footer:** "Draft reply email" and "Download .ics" buttons (enabled once a slot is selected).

**Modals / Output panels**
- **Reply preview**: editable textarea pre-filled with the generated email + "Copy to clipboard" button.
- `.ics` triggers a file download directly (`negotiated-meeting.ics`).

**State feedback:** subtle toast on save-to-localStorage, copy success, and download. Everything recomputes live where cheap; the heavy overlap computation runs on the explicit "Find slots" click.

---

## 5. File Structure

```
inbox-calendar-negotiator/
├── index.html        # App shell: zones A/B/C markup, semantic structure, links css/js
├── styles.css        # All styling: layout (CSS grid/flex), theme tokens, responsive, slot picker
├── app.js            # Bootstrap + UI controller: event wiring, render, localStorage glue
├── parser.js         # Email-thread heuristics: name & time extraction; LLM stub
├── scheduler.js      # Core engine: timezone math, overlap, slot ranking/fairness
├── ics.js            # RFC 5545 .ics text generation + download trigger
├── email.js          # Reply-email draft templating (per-recipient local times)
├── sample-data.js    # Preloaded sample thread + 3 participants
└── PLAN.md           # This document
```

Files are loaded as plain `<script>` tags (no modules required, but each file exposes its API on a single namespace object, e.g. `window.Negotiator.scheduler`, to keep globals clean). No bundler. Opening `index.html` or serving via `python -m http.server` both work.

**Responsibilities**
- **index.html** — Structure and accessible markup only; no inline logic. Contains template fragments (e.g. a `<template id="participant-card">`).
- **styles.css** — Visual system: CSS custom properties for colors/spacing, light/dark via `prefers-color-scheme`, responsive breakpoints, the slot-picker and fairness-badge styles.
- **app.js** — Owns app state (`{thread, participants[], params, slots[], selection}`), renders the DOM, wires buttons, debounces persistence. Calls into the other modules. The only file that touches the DOM heavily.
- **parser.js** — `parseThread(text) → {names[], mentionedTimes[]}`. Pure functions, regex/heuristic-based. Exports `llmParseStub()` marking where a real NLP/LLM call would go.
- **scheduler.js** — `findSlots(participants, params) → rankedSlot[]`. Timezone offset math, busy/free modeling, intersection, fairness scoring, ranking. Pure, testable, no DOM.
- **ics.js** — `buildIcs(slot, meta) → string` and `downloadIcs(...)`.
- **email.js** — `draftReply(slot(s), participants, meta) → string`.
- **sample-data.js** — Exported constant objects used when storage is empty or "Load sample" is clicked.

---

## 6. Core Logic & Heuristics

### 6.1 Timezone model
Keep it simple and dependency-free: each participant has an integer/half-integer **UTC offset** (from a fixed dropdown list, e.g. `−8, −5, 0, +1, +5.5, +9`). All internal computation happens in **UTC minutes-since-midnight on a given date**. A participant's local working window `[startLocal, endLocal]` converts to a UTC window by subtracting the offset: `startUTC = startLocal − offset`. (DST is explicitly out of scope for MVP — offsets are fixed; note this as a known limitation and a stretch item via the IANA `Intl` API.)

### 6.2 Slot generation & overlap
For each date in the search range (skipping weekends unless enabled):
1. For each participant, compute their available UTC interval(s) for that date (working window minus blackouts), handling wrap-around when an offset pushes a window across the UTC date boundary.
2. **Intersect** all participants' intervals → the group's free UTC interval(s) for that date.
3. **Slice** each free interval into candidate start times on a fixed granularity (e.g. every 30 min) where `start + duration ≤ intervalEnd`. Apply global earliest/latest filters.
4. Collect candidate slots across all dates.

Use a standard interval-intersection: sort, sweep, keep regions covered by all N participants. O(N log N) per date — trivial for realistic inputs.

### 6.3 Ranking & fairness
Score each candidate slot and sort ascending by a composite key:
- **Earliness** — earlier dates and earlier-in-range slots preferred (primary tiebreaker toward "soonest").
- **Fairness** — for each participant compute how "civilized" the slot's *local* time is. Define a comfort function peaking mid-day (e.g. 9–11am and 2–4pm best, edges of working hours worse). Fairness score = aggregate that penalizes the *worst-off* participant (minimize the maximum discomfort) so no single person is repeatedly sacrificed. Expose a badge: **Great** (everyone comfortable), **OK** (mild edge times), **Skewed** (someone near their boundary).
- **Composite:** `rank = w_fair · discomfort + w_early · earlinessIndex`. Default weights favor fairness, with earliness breaking ties. Weights are constants at top of `scheduler.js` (easy to tune).

Return the top N (e.g. 8) ranked slots.

### 6.4 Email-thread parsing heuristics
`parser.js` is deliberately simple and regex-driven:
- **Names:** match `From:` / `To:` / `Cc:` header lines and email-address local parts; capitalized name patterns near greetings ("Hi Aisha,", "Thanks, Diego"); dedupe.
- **Times/dates:** regexes for `\b\d{1,2}(:\d{2})?\s?(am|pm)\b`, weekday names, `\b(\d{1,2})/(\d{1,2})\b`, and phrases like "next Tuesday", "morning", "EOD". These populate the "mentioned constraints" panel as hints — not authoritative inputs.
- **LLM stub:** `llmParseStub(text)` returns the heuristic result and contains a clearly commented block:
  ```js
  // STUB: a real NLP/LLM integration would POST `text` to an endpoint
  // and return structured {participants, constraints, timezones}.
  // Intentionally left unimplemented to keep the app offline & key-free.
  ```
  A toggle in the UI ("Use smart parsing — coming soon") is disabled and points here.

### 6.5 `.ics` generation
Build RFC 5545 text manually:
- `BEGIN:VCALENDAR` / `VERSION:2.0` / `PRODID` / `BEGIN:VEVENT`.
- `UID` = random + `@negotiator.local`; `DTSTAMP`, `DTSTART`, `DTEND` in UTC `Z` form (`YYYYMMDDTHHMMSSZ`) computed from the slot's UTC minutes.
- `SUMMARY`, `DESCRIPTION` (include the per-zone times), `ATTENDEE` lines per participant.
- Proper CRLF line endings and line folding at 75 octets.
- Trigger download via a `Blob` + object URL anchor click.

### 6.6 Persistence
On every meaningful state change, debounce-save `{thread, participants, params}` to `localStorage` under one namespaced key. On load: if key present, restore; else seed from `sample-data.js`. "Reset" clears the key and reseeds the sample.

---

## 7. Sample / Demo Data (`sample-data.js`)

**Three participants in distinct timezones** so overlap is real but non-trivial:
- **You** — Host, New York, UTC−4, 09:00–17:00, weekdays.
- **Aisha** — London, UTC+1, 09:00–18:00, weekdays.
- **Diego** — San Francisco, UTC−7, 08:00–16:00, weekdays.

(Overlap exists in the NY-afternoon / London-evening / SF-late-morning band, producing a few fair slots and some skewed ones — good for demoing fairness.)

**Sample thread** (realistic, multi-reply, with timezone friction):

```
From: Aisha Khan <aisha@globex.co.uk>
To: Sam Rivera <sam@acme.com>
Cc: Diego Morales <diego@acme.com>
Subject: Re: Q3 partnership sync

Hi Sam,

Thanks for setting this up. I'm in London, so afternoons your time work
best for me. Tuesday or Wednesday next week ideally — I'm out Thursday.

Best,
Aisha

> On Mon, Sam Rivera wrote:
> Hi both, let's find 45 minutes next week for the partnership review.
> I'm in New York. Diego, you're on the West Coast, right?
>
> > Diego here — yep, San Francisco. Mornings are tight for me before 9,
> > and I have a hard stop at 4pm my time. Tuesday afternoon (yours) is great.
```

On first load this thread is in the textarea, the three participants are populated, duration defaults to 45 min, and a "Find slots" run yields ranked results immediately — so the app is demonstrably useful before the user types anything.

---

## 8. Build Checklist (Ordered)

1. **Scaffold** `index.html` shell with the three zones, semantic landmarks, and `<template>` fragments; link `styles.css` and the JS files.
2. **Theme & layout** in `styles.css`: CSS custom properties, responsive grid (single-column mobile → two-column desktop), base typography. Get the empty shell looking clean.
3. **sample-data.js**: define the 3 participants + thread constants and the `Negotiator` namespace object.
4. **scheduler.js**: timezone offset → UTC conversion, interval intersection, slot slicing. Add a few inline assertions / a tiny `console.assert` test block for known inputs.
5. **Fairness & ranking** in `scheduler.js`: comfort function, composite score, badge mapping, top-N.
6. **app.js state + render**: render participant cards and params from state; wire add/edit/remove; render ranked slots into the picker; selection handling.
7. **localStorage glue**: debounced save, load-or-seed on boot, Reset.
8. **parser.js**: name/time regex heuristics, "Detected" panel rendering, "Add as participant" chips, and the documented LLM stub + disabled toggle.
9. **email.js**: reply-draft template with per-recipient local-time rendering; preview panel + copy-to-clipboard.
10. **ics.js**: RFC 5545 builder with correct UTC timestamps, folding, CRLF; Blob download.
11. **Slot picker polish**: fairness badges, per-person time breakdown, empty/no-overlap state with the binding-constraint hint.
12. **Cross-cutting polish**: toasts, keyboard/focus accessibility on cards and slots, dark-mode pass, responsive QA at mobile width.
13. **Verification**: open via `python -m http.server`, confirm first-load demo works end-to-end (parse → find → pick → draft → download), reload restores state, Reset reseeds. Sanity-check the `.ics` imports into a real calendar app.

---

## 9. Stretch Ideas

- **Real DST-aware timezones** using `Intl.DateTimeFormat` with IANA zone names instead of fixed offsets.
- **Live LLM/NLP parsing** wired to the existing stub (BYO key, kept optional and clearly off by default to preserve the offline guarantee).
- **Multi-slot offer** in the reply ("Here are three options...") with one-click `.ics` per option.
- **Per-participant busy blocks** (paste existing calendar events / FreeBusy) beyond simple working hours.
- **Round-robin fairness memory** — track who got the inconvenient slot last time and bias future ranking to balance over a series of meetings.
- **Shareable state link** — encode participants+params into a URL hash so the host can send a pre-filled link instead of re-entering data.
- **Drag-to-adjust working hours** on a visual 24h timeline per participant.
- **`mailto:` / Gmail compose deep-link** to open the drafted reply directly in the user's mail client.
- **Confidence highlighting** on parsed names/times so the user can trust-but-verify heuristic extraction.
