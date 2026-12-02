# Security Policy

## Architecture & Privacy Model

FairSlot is a **zero-database, client-side application**:
- No user accounts, server-side sessions, or persistent storage.
- Shareable links encode only the meeting title, date, duration, and timezone list in the URL fragment (`#s=...`), which browsers do not transmit in HTTP requests to servers.
- All untrusted URL hash payloads are strictly bounded and validated (including IANA timezone checks) before hydration, and `.ics` exports sanitize CRLF/control characters to prevent calendar property injection.
- HTTP security headers (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`) are enforced in `next.config.ts`.

## Reporting a Vulnerability

Please open a private security advisory in GitHub (**Security → Advisories → Report a vulnerability**) with reproduction steps. We aim to triage reports within 48 hours.
