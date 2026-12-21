# Changelog

## 1.0.0 — 2026-12-21

First public release of **SecretGuard — Real-time API Key & Secret Leak Blocker**.

### Free
- Real-time diagnostics on open, edit (debounced) and save with 48 built-in secret patterns plus Shannon-entropy detection.
- One-click Quick Fix: replace a secret with `[REDACTED]` or `process.env.<NAME>`.
- Commands: Scan Current File, Scan Open Tabs, Fix All Issues in Current File, Open Menu.
- `.secretguardignore` path patterns and `rule:<id>` directives are honoured by live diagnostics.

### Pro ($19 one-time lifetime license via Gumroad, 7-day offline grace)
- Scan Workspace and Scan Git Staged Changes.
- Pre-commit secret guard: install / remove a Git `pre-commit` hook powered by the bundled `secretguard-cli.js`.
- Create/open `.secretguardignore`.
- Manage custom regex rules (`secretguard.customRules`).
- Export Security Audit Report as Markdown or JSON.
- License commands: Activate Pro License…, Verify License Now, Remove License Key, Get Pro ($19 Lifetime)….

### Privacy & policy
- No telemetry. The only network call is Gumroad license verification (`api.gumroad.com`).
- MIT licensed, unminified bundle, no runtime dependencies.
