# SecretGuard v1.0.0 — Real-time API Key & Secret Leak Blocker

First public release of SecretGuard for VS Code, Cursor and Windsurf.

## What's included

### Free tier
- **Real-time diagnostics** while you type, paste or save — 48 built-in secret patterns (AI providers, cloud keys, GitHub/GitLab/npm/PyPI tokens, Stripe/Shopify keys, Slack/Discord/Telegram webhooks, JWTs, private key blocks, database URIs with passwords, generic assignments, ...) plus Shannon-entropy detection.
- **One-click Quick Fix** — replace a detected secret with `[REDACTED]` or `process.env.<SECRET_NAME>` (the variable name is inferred from the surrounding assignment or the matching rule).
- Commands: `Scan Current File`, `Scan Open Tabs`, `Fix All Issues in Current File`, `Open Menu`.
- `.secretguardignore` path patterns and `rule:<id>` directives are honoured by live diagnostics.

### Pro — $19 one-time lifetime license
- `Scan Workspace` and `Scan Git Staged Changes`
- **Pre-commit secret guard** — installs a Git `pre-commit` hook backed by the bundled `dist/secretguard-cli.js`; blocks commits containing secrets (and never overwrites a foreign hook without permission)
- `.secretguardignore` editor (starter template)
- **Custom regex rules** (`secretguard.customRules`, shared with the pre-commit CLI)
- **Security audit reports** — Markdown or JSON export with masked previews

License: $19 one-time lifetime via Gumroad — https://gaiceson.gumroad.com/l/secretguard-pro
(verified with `https://api.gumroad.com/v2/licenses/verify`, 7-day offline grace)

## Install

Download `secretguard-1.0.0.vsix` from this release and run:

```bash
code --install-extension secretguard-1.0.0.vsix
```

Or install from the VS Code Marketplace: https://marketplace.visualstudio.com/items?itemName=ohtoson.secretguard-pro

## Verification
- Vitest: 221/221 tests passed (13 test files)
- Built-VSIX smoke test: 19/19 checks (including a real `git commit` blocked by the installed pre-commit hook)
- Privacy: no telemetry; the only network call is Gumroad license verification. MIT licensed, unminified, zero runtime dependencies.
