# FairSlot — Friend Hangout & Fair Timezone Overlap

A compact web app for finding the best time to hang out with friends across timezones—**automatically grouping places that share a clock**, detecting **cross-dateline local weekends vs weekdays**, flagging **DST drift**, generating **fair 2-, 3-, or 4-week rotating schedules**, overlaying **local `.ics` busy blocks**, and running **live or zero-database squad polls**.

## Features

- **Smart Timezone Grouping**: Collapses places sharing a UTC offset into compact rows (e.g., *Tangerang, Bandung, Ho Chi Minh* → `Tangerang +2`; *Negeri Sembilan, Taipei* → `Negeri Sembilan +1`; *Pasadena, CA*) with a clickable `+N` pill to inspect or remove individual places.
- **Auto (Local Day) · Weekends · Weekdays Split**: Compare **Auto** (applies Weekend `10a–11p` to cities on Sat/Sun and Weekday `6p–11:30p` to cities on Mon–Fri—ideal for Pasadena Friday night = Asia Saturday morning), **Weekends**, and **Weekdays** with live fairness score badges, local day-of-week clocks (`Fri`/`Sat`), per-zone priority (`1.5× / 1× / 0.5×`), and hard **No 1a–7a** sleep guardrails (`⚙`).
- **Live `NOW` Hairline & Saved Squads**: Real-time vertical `NOW` needle across every ribbon plus browser-local **+ Save Squad** presets (`localStorage`).
- **DST Drift Alerts**: Flags upcoming Daylight Saving Time shifts over the next 8 weeks with 1-click post-DST preview.
- **Fair Rotation Optimizer (2 / 3 / 4 Weeks + Bi-Weekly)**: Balances weekly hangout times with `±30m` manual week nudging and recurring `.ics` `RRULE`s.
- **Privacy-First Local `.ics` Busy Overlay**: Drop any `.ics` calendar locally in your browser to hatch busy blocks onto the timeline—never uploaded to any server.
- **Live Polls (`/?poll=ID`) & Zero-Database `#s=` Polls**: Vote `✓ Works / ~ Stretch / ✕ Nope` on top candidates. Works zero-database via `#s=...` hash links + vote merging, OR creates short 7-day Live Poll links via `/api/poll` (supports optional `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` for persistent cross-instance storage; see `.env.example`).
- **One-Click Exports, `/api/og` & `/api/slash`**:
  - Copy **Chat**, native **`<t:Discord>`** dynamic timestamps (`<t:UNIX:F>` / `<t:UNIX:R>`), or **Markdown** tables; download **`.ics`**; or open directly in **Google Calendar** / **Outlook Web**.
  - Dynamic **OpenGraph PNG preview card** at `/api/og`.
  - Quick in-app **`/fairslot`** command bar (`/` shortcut) and serverless Slack/Discord endpoint at `POST /api/slash`.

## Local Development & Testing

```bash
npm install
npm run dev          # Local dev server
npm test             # Vitest unit tests
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript strict check
npm run build        # Production build
npm run test:e2e     # Playwright end-to-end tests against production build
```
