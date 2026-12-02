# FairSlot — Global Team Fairness Scheduler & Circadian Timezone Studio

A zero-database, single-page web app that solves the hardest part of global remote work: **finding meeting times that respect everyone’s circadian rhythm—and automatically generating fair 2-week or 3-week rotating schedules when a team spans 3+ continents.**

## Features

- **Circadian Solar Ribbons & 48-Slot Heat-Strip**: Visualize core working hours, early/late stretches, evening, and sleep zones across up to 8 teammates with real DST-accurate IANA timezones (including half-hour and 45-minute zones like `Asia/Kolkata` and `Asia/Kathmandu`).
- **Interactive Scrubber**: Drag across any city ribbon or the 24-hour Fairness Heat-Strip (or use `←` / `→` arrow keys) to scrub in 30-minute increments, or click **Snap to Best**.
- **Fair Rotation Optimizer (2-Week / 3-Week)**: For "impossible triangle" teams (e.g. San Francisco · London · Tokyo), computes the set of alternating weekly meeting slots that maximizes the worst-off teammate’s cycle average comfort so nobody eats the 11 PM or 6 AM call every week.
- **Zero-Database Exports**:
  - One-click **Slack / Email** and **Markdown** schedule summaries
  - Standards-compliant **`.ics` calendar invite download** (exports multi-week rotations as recurring events with `RRULE:FREQ=WEEKLY;INTERVAL=2` or `3`)
  - **Shareable Permalink** encoded directly into the URL hash (`#s=...`)

## Local Development & Testing

```bash
npm install
npm run dev          # Local dev server
npm test             # Vitest unit tests (DST transitions, fractional zones, rotation math, ICS & hash security)
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript strict check
npm run build        # Production build
npm run test:e2e     # Playwright end-to-end tests against production build
```

## Security & CI

- Strict HTTP security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`) configured in `next.config.ts`.
- GitHub Actions runs dependency audit (`npm audit --audit-level=moderate`), ESLint, TypeScript check, Vitest unit tests, production build, and Playwright E2E tests on every push and pull request.
- Deploy directly on [Vercel](https://vercel.com/new) with zero configuration and zero environment variables required.
