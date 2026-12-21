# SecretGuard — Real-time API Key & Secret Leak Blocker

SecretGuard watches your code as you type, paste and save and flags API keys, tokens, passwords, private keys and other secrets **before they reach Git history**.

- **Free core** — real-time diagnostics, one-click Quick Fix and file/tab scans.
- **Pro ($19 one-time lifetime license)** — workspace-wide scan, Git staged-changes scan, a pre-commit secret guard, `.secretguardignore`, custom regex rules and Markdown/JSON security audit reports.

Works in VS Code, Cursor, Windsurf and other VS Code-compatible editors (VS Code `1.85` or newer).

## Features

### Free (always included)

- **Real-time diagnostics** — when you open, edit (debounced) or save a file, SecretGuard underlines suspected secrets with a squiggle and lists them in the Problems panel. It ships **48 built-in patterns** covering:
  - AI providers (Anthropic, OpenAI, OpenRouter, Google AI / Gemini, Hugging Face, Replicate, Groq, Perplexity)
  - Cloud (AWS access key IDs and secret access keys, Azure Storage account keys, DigitalOcean, Supabase)
  - Version control & package registries (GitHub classic/OAuth/App/fine-grained tokens, GitLab, npm, PyPI, RubyGems, Docker Hub)
  - Payments (Stripe secret/restricted keys, Square, Shopify)
  - Messaging & SaaS (Slack tokens/webhooks, Discord bot tokens/webhooks, Telegram bot tokens, Twilio, SendGrid, Mailgun, Mailchimp, Notion, Airtable, Figma, Linear)
  - Auth & keys (JWTs, private key blocks, Bearer tokens, OAuth client secrets, passwords in URLs, database URIs with passwords)
  - Generic hard-coded API key / token / password assignments and `.env`-style secret assignments
  - **Shannon-entropy detection** for unknown high-entropy strings assigned with `=` or `:`
- **One-click Quick Fix** — the lightbulb menu offers:
  - `Replace with [REDACTED]`
  - `Replace with process.env.<NAME>` — the variable name comes from the surrounding assignment (for example `const stripeSecretKey = "…"` → `process.env.STRIPE_SECRET_KEY`) or from the rule that matched.
- **Scan Current File** and **Scan Open Tabs**.
- **Fix All Issues in Current File** — bulk-replace every finding in the active file with `[REDACTED]` or `process.env` references.

### Pro — $19 one-time lifetime license

Get Pro at **https://gaiceson.gumroad.com/l/secretguard-pro**

- **Scan Workspace (Pro)** — scans every text file in the workspace, respects `.secretguardignore`, skips binaries, lock files and oversized files, and paints all findings in the Problems panel.
- **Scan Git Staged Changes (Pro)** — checks exactly what is about to be committed (the staged/index content, not your unsaved working tree).
- **Pre-commit secret guard (Pro)** — one command installs a Git `pre-commit` hook that blocks commits containing secrets; one command removes it.
  - **Install Pre-commit Guard (Pro)** writes `.git/hooks/pre-commit`, a small Node script that runs the bundled `dist/secretguard-cli.js --staged` scanner.
  - Existing hooks that were not created by SecretGuard are never overwritten without permission — you can back up and replace them explicitly.
  - **Remove Pre-commit Guard (Pro)** removes only the SecretGuard hook.
  - Emergency bypass: `git commit --no-verify`
- **`.secretguardignore` (Pro)** — gitignore-style ignore patterns plus `rule:<rule-id>` lines that disable individual rules for the workspace. The command creates a starter file if it does not exist and opens it in the editor.
- **Custom regex rules (Pro)** — add your own secret patterns (name + regular expression + severity) through the command or the `secretguard.customRules` setting. Prefix a pattern with `(?i)` for case-insensitive matching. Rules are stored in workspace settings so the pre-commit guard uses the same rules.
- **Export Security Audit Report (Pro)** — writes a Markdown or JSON report (`SecretGuard-Report-<timestamp>.md|json`) to the workspace root with summary counts, per-rule tables, masked previews, recommendations and file/line locations.

## Commands

| Command | Tier | What it does |
| --- | --- | --- |
| `SecretGuard: Scan Current File` | Free | Scan the active editor and refresh diagnostics |
| `SecretGuard: Scan Open Tabs` | Free | Scan every open file tab and summarise findings |
| `SecretGuard: Fix All Issues in Current File` | Free | Replace every finding in the active file |
| `SecretGuard: Open Menu` | Free | Quick Pick with every SecretGuard command |
| `SecretGuard: Scan Workspace (Pro)` | Pro | Workspace-wide scan |
| `SecretGuard: Scan Git Staged Changes (Pro)` | Pro | Scan staged changes |
| `SecretGuard: Install Pre-commit Guard (Pro)` | Pro | Install the Git pre-commit hook |
| `SecretGuard: Remove Pre-commit Guard (Pro)` | Pro | Remove the SecretGuard hook |
| `SecretGuard: Open/Create .secretguardignore (Pro)` | Pro | Create or open the ignore file |
| `SecretGuard: Manage Custom Regex Rules (Pro)` | Pro | Add / list / remove custom rules |
| `SecretGuard: Export Security Audit Report (Pro)` | Pro | Export a Markdown or JSON audit report |
| `SecretGuard: Activate Pro License…` | — | Enter a Gumroad license key |
| `SecretGuard: Verify License Now` | — | Re-check the saved license |
| `SecretGuard: Remove License Key` | — | Return to the Free tier |
| `SecretGuard: Get Pro ($19 Lifetime)…` | — | Open the Gumroad checkout page |

## Activate SecretGuard Pro

1. Buy the $19 one-time lifetime license at **https://gaiceson.gumroad.com/l/secretguard-pro** (your receipt contains a unique key).
2. In VS Code open the Command Palette (`Ctrl/Cmd + Shift + P`) and run **SecretGuard: Activate Pro License…**
3. Paste the license key and press Enter. The status bar switches to **SecretGuard Pro** and every Pro feature unlocks.

How the license works:

- The key is verified with Gumroad's License API: `POST https://api.gumroad.com/v2/licenses/verify` with the SecretGuard product id, your key and `increment_uses_count=false`.
- A verified license is cached for **7 days offline**: if Gumroad cannot be reached, Pro stays active during that grace period. After 7 days without a successful verification, Pro locks until you reconnect.
- Refunded, disputed or charged-back purchases lock immediately.
- The key is stored in VS Code's **SecretStorage** (OS keychain) and the cached state in the extension's global state. Re-checks happen at most once every 24 hours.

## `.secretguardignore`

Placed at the workspace root, `.secretguardignore` uses gitignore-style path patterns and `rule:` directives:

```gitignore
# Paths skipped by workspace scans, live diagnostics and the pre-commit guard
node_modules/
dist/
build/
*.lock

# Disable individual rules (ids are shown in parentheses in diagnostics/reports)
rule:generic-password-assignment
rule:high-entropy-string
```

## Custom regex rules (Pro)

Use **SecretGuard: Manage Custom Regex Rules (Pro)** or add them to settings:

```json
{
  "secretguard.customRules": [
    { "name": "Internal service token", "pattern": "corp_[A-Za-z0-9]{32}", "severity": "error" }
  ]
}
```

The pattern is a JavaScript regular expression without slashes. Custom rules match the whole matched text, and appear in diagnostics as `custom:<rule-name>`.

## Settings

| Setting | Default | Description |
| --- | --- | --- |
| `secretguard.enabled` | `true` | Enable real-time diagnostics |
| `secretguard.entropyDetection` | `true` | Flag high-entropy strings assigned to variables/properties |
| `secretguard.entropyThreshold` | `3.6` | Minimum Shannon entropy (bits per character) for the entropy rule |
| `secretguard.maxFileSizeKB` | `512` | Files larger than this (KB) are skipped |
| `secretguard.customRules` | `[]` | **Pro** — custom regex rules |

## Privacy & network use

- **No telemetry** — no analytics, no crash reporting, no remote code, no advertising identifiers.
- Everything is scanned locally on your machine.
- The only network request is Gumroad license verification for Pro (`https://api.gumroad.com/v2/licenses/verify`), made when you activate a key or when a due re-check runs (at most once per 24 hours).
- Diagnostics, logs and reports show **masked previews only** (typically the first and last few characters); raw secrets are never logged or written to reports.

## Limitations

- Detection is heuristic. Review every finding before rotating a credential, and expect occasional false positives from the generic assignment and entropy rules.
- Workspace scans cover local text files; binary files, lock files, `node_modules` and files over `secretguard.maxFileSizeKB` are skipped.
- The pre-commit hook requires `node` on your PATH (VS Code installs Node-based editors with one available).
- The pre-commit guard checks staged files; it does not rewrite Git history. Rotate any credential that has already been pushed.

## License

MIT © 2026 Ohtoson — source code and releases: https://github.com/gaiceson/secretguard-vscode
