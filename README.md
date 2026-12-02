# FairSlot — Friend Hangout & Fair Timezone Overlap

A compact, zero-database web app for finding the best time to hang out with friends across timezones—**automatically grouping places that share a clock into one clean row** and generating **fair 2-week or 3-week rotating schedules** when schedules split across continents.

## Features

- **Smart Timezone Grouping**: Add places like *Tangerang, Bandung, Ho Chi Minh, Negeri Sembilan, Taipei,* and *Pasadena, CA* and FairSlot collapses identical UTC offsets into compact rows (`Tangerang +2`, `Negeri Sembilan +1`, `Pasadena, CA`)—click `+N` to inspect or manage individual places without clutter.
- **Weekend & Weeknight Vibes**: Flip between **Weekend** (`10:00 AM–11:00 PM`) and **Weeknight** (`6:00 PM–11:30 PM`) hangout windows, or customize free hours per timezone (`⚙`).
- **Interactive Circadian Ribbon & Scrubber**: Drag across the 24-hour solar ribbons or 48-slot Fairness Heat-Strip (or press `←` / `→`) to scrub in 30-minute increments, or click **Snap to Best**.
- **Fair Rotation Optimizer (2-Week / 3-Week)**: Balances weekly hangout times so no single timezone is stuck staying up past midnight every week.
- **Zero-Database Sharing**: Copy compact **Discord / WhatsApp** or **Markdown** schedules, download **`.ics`** calendar invites (including recurring rotation `RRULE`s), or share a **Permalink** (`#s=...`).

## Local Development & Testing

```bash
npm install
npm run dev          # Local dev server
npm test             # Vitest unit tests (grouping, DST, fractional zones, rotation math, ICS & hash security)
npm run lint         # ESLint
npx tsc --noEmit     # TypeScript strict check
npm run build        # Production build
npm run test:e2e     # Playwright end-to-end tests against production build
```
