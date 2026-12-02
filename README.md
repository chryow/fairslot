# FairSlot — Friend Hangout & Fair Timezone Overlap

A compact, zero-database web app for finding the best time to hang out with friends across timezones—**automatically grouping places that share a clock into one clean row**, flagging **DST drift**, generating **fair 2-, 3-, or 4-week rotating schedules**, overlaying **local `.ics` busy blocks**, and running **zero-database async squad polls**.

## Features

- **Smart Timezone Grouping**: Collapses places sharing a UTC offset into compact rows (e.g., *Tangerang, Bandung, Ho Chi Minh* → `Tangerang +2`; *Negeri Sembilan, Taipei* → `Negeri Sembilan +1`; *Pasadena, CA*) with a clickable `+N` pill to expand/manage individual places.
- **Weekends vs Weekdays Split + Guardrails**: Switch between **Weekends** (`10:00 AM–11:00 PM`) and **Weekdays** (`6:00 PM–11:30 PM`) with live fairness score badges for both, local day-of-week prefixes (`Fri`/`Sat`), per-zone priority (**Must-Attend 1.5× / Normal / Optional 0.5×**), and hard **No 1a–7a** sleep guardrails (`⚙`).
- **DST Drift Alerts**: Automatically detects upcoming Daylight Saving Time shifts over the next 8 weeks (e.g., Pasadena shifting `PST → PDT` while Asia stays fixed) with 1-click post-DST preview.
- **Fair Rotation Optimizer (2 / 3 / 4 Weeks + Bi-Weekly)**: Computes balanced rotating hangout slots, lets you nudge any individual week by `±30m`, and exports recurring `.ics` `RRULE`s.
- **Privacy-First Local `.ics` Busy Overlay**: Drop any `.ics` calendar locally in your browser to hatch busy blocks right onto the timeline—never uploaded to any server.
- **Async Squad Poll & Vote Merging**: Vote `✓ Works / ~ Stretch / ✕ Nope` on top candidates, share zero-database poll links (`#s=...`), and merge friends’ independent poll links locally.
- **One-Click Exports, `/api/og` & `/api/slash`**:
  - Copy **Discord / WhatsApp** or **Markdown** summaries, download **`.ics`**, or open directly in **Google Calendar** / **Outlook Web**.
  - Dynamic **OpenGraph PNG preview card** at `/api/og`.
  - Quick in-app **`/fairslot`** command bar (`/` shortcut) and serverless Slack/Discord endpoint at `POST /api/slash`.

## Local Development & Testing

```bash
npm install
npm run dev          # Local dev server
npm test             # Vitest unit tests (grouping, DST drift, guardrails, 4-wk rotation, .ics parser, slash parser, security)
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript strict check
npm run build        # Production build
npm run test:e2e     # Playwright end-to-end tests against production build
```
