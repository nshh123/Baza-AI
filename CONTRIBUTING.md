# Contributing to Baza AI

First off, thank you for considering contributing to **Baza AI** (*Murakoze cyane* / *Merci beaucoup*)!

Baza AI is built to empower Rwandan micro-merchants (*Abacuruzi*) and everyday WhatsApp users with a dependable, zero-cost AI assistant running entirely on free-tier infrastructure. Every improvement—whether refining a Kinyarwanda phrase, adding a new MTN Mobile Money SMS pattern, optimizing latency, or extending test coverage—directly helps real users.

Please read our [Code of Conduct](./CODE_OF_CONDUCT.md) and review the guidelines below before submitting your contribution.

---

## Table of Contents

1. [Ways to Contribute](#ways-to-contribute)
2. [Development Environment Setup](#development-environment-setup)
3. [Local Testing Without a Live WhatsApp Number](#local-testing-without-a-live-whatsapp-number)
4. [Architectural Guardrails](#architectural-guardrails)
5. [Database Schema & Migrations](#database-schema--migrations)
6. [Coding Standards & Commit Conventions](#coding-standards--commit-conventions)
7. [Submitting a Pull Request](#submitting-a-pull-request)
8. [License & Attribution](#license--attribution)

---

## Ways to Contribute

- **Multilingual & Cultural Localization (`rw` / `en` / `fr`)** — Improve naturalness and business terminology in Kinyarwanda (*kurangura*, *amadeni*, *ikaye*, *raporo*), French, and English across `src/utils/formatting.ts`, `src/controllers/webhook.ts`, and system prompts.
- **Mobile Money SMS Corpus (`src/utils/momoParser.ts`)** — Contribute anonymized SMS templates and unit tests for MTN Rwanda `M-Money` variants, MoMoPay merchant notifications, or Airtel Money formats.
- **Automated Testing (`tests/`)** — Add unit tests for deterministic parsers, timezone edge cases, RWF ledger calculations, and WhatsApp text normalizers.
- **Shop & Personal Capabilities** — Propose or build high-impact tools (e.g., CSV/PDF ledger exports, multi-staff shop permissions, weekly/monthly trend summaries, semantic `pgvector` memory recall).
- **Documentation & Tutorials** — Clarify Meta Cloud API onboarding steps, free-tier hosting guides, or troubleshooting recipes.

> **Tip:** For major architectural changes or new database tables, open a [Feature Request Issue](https://github.com/nshh123/Baza-AI/issues/new/choose) first so we can align on design and free-tier constraints before you invest time coding.

---

## Development Environment Setup

### Prerequisites

- **Node.js** `v18.0.0` or higher (`v20 LTS` or `v22 LTS` recommended)
- **npm** `v9+`
- A free **[Supabase](https://supabase.com)** project (for database integration work)
- A free **[Google AI Studio](https://aistudio.google.com/apikey)** API key (`GEMINI_API_KEY`)
- *(Optional, for end-to-end WhatsApp testing)* A **[Meta Developer App](https://developers.facebook.com)** with the WhatsApp product enabled and **[Cloudflare Quick Tunnels (`cloudflared`)](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)**

### Step-by-Step Setup

1. **Fork and clone the repository:**
   ```bash
   git clone https://github.com/<your-username>/Baza-AI.git
   cd Baza-AI
   git remote add upstream https://github.com/nshh123/Baza-AI.git
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Populate `.env` with your local credentials. Never commit `.env` or real tokens.

4. **Initialize the Supabase schema:**
   Open the **SQL Editor** in your Supabase dashboard, paste the contents of [`supabase_schema.sql`](./supabase_schema.sql), and click **Run**. The script uses idempotent `IF NOT EXISTS` DDL statements and is safe to re-run.

5. **Start the development server:**
   ```bash
   npm run dev
   ```

6. **Verify types, tests, and build:**
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```

---

## Local Testing Without a Live WhatsApp Number

You do **not** need a live Meta WhatsApp Business Account to develop and test pure utilities (such as `momoParser.ts`, `formatting.ts`, or `timezone.ts`)—simply add unit tests in `tests/` and run `npm test`.

To simulate an inbound signed Meta webhook `POST /webhook` locally:

```bash
PAYLOAD='{"object":"whatsapp_business_account","entry":[{"changes":[{"value":{"contacts":[{"profile":{"name":"Test Merchant"}}],"messages":[{"id":"wamid.test.001","from":"250780000000","type":"text","text":{"body":"Nagurishije umuceri 5,000 RWF cash"}}]}}]}]}'

SIG=$(printf '%s' "$PAYLOAD" | openssl dgst -sha256 -hmac "$META_APP_SECRET" | awk '{print $2}')

curl -i -X POST http://localhost:3000/webhook \
  -H "Content-Type: application/json" \
  -H "X-Hub-Signature-256: sha256=$SIG" \
  -d "$PAYLOAD"
```

If you are testing end-to-end with Meta's sandbox test number, expose port `3000` without creating an account via Cloudflare Tunnel:

```bash
cloudflared tunnel --url http://localhost:3000
```

Set `https://<your-tunnel>.trycloudflare.com/webhook` as the Callback URL in your Meta App's **WhatsApp -> Configuration** panel alongside your `META_VERIFY_TOKEN`.

---

## Architectural Guardrails

Baza AI is engineered to run reliably on **100% free-tier infrastructure**. Please uphold these core patterns in all contributions:

1. **Protect Free-Tier LLM Quotas (Deterministic First):**
   - Handle WhatsApp interactive button taps (`interactive.button_reply`) deterministically in `src/controllers/webhook.ts` with zero Gemini calls.
   - Pre-parse structured inputs like MTN `M-Money` SMS messages deterministically (`src/utils/momoParser.ts`) before falling back to LLM extraction.
2. **Parallelize Independent I/O:**
   - Use `Promise.all(...)` when fetching independent user context (`memories`, `conversations`, `tasks`, `reminders`, `shop` state) or dispatching typing indicators alongside message claiming. Keep `T+0ms` typing indicator responsiveness intact.
3. **Idempotency & Atomic Claiming:**
   - Webhooks retry and cold-starting free hosts cause cron ticks to overlap. Always use atomic database claims (like `claimMessageId`, `claimReminder`, `claimDigestSlot`, and partial unique indexes like `idx_shop_tx_momo_unique`) before executing side effects.
4. **Respect WhatsApp Cloud API Limits:**
   - Plain text bodies must never exceed `4096` characters (`sendWhatsAppMessage` automatically chunks at natural boundaries—always route outbound text through `src/services/whatsapp.ts`).
   - Quick-reply interactive messages support **at most 3 buttons**, and each button `title` must be **20 characters or fewer**.
   - Sanitize LLM output through `toWhatsAppFormatting()` so Markdown `**bold**` and `* ` list markers render cleanly in WhatsApp.
5. **Two-Phase Staging for High-Blast-Radius Actions:**
   - Multi-entry extractions (such as *ikaye* handwritten notebook OCR or bulk SMS dumps) must stage into `pending_batches` with `✅ Confirm` / `❌ Cancel` buttons rather than mutating the shop ledger unreviewed.

---

## Database Schema & Migrations

All PostgreSQL schema definitions live in [`supabase_schema.sql`](./supabase_schema.sql). When modifying the schema:

- Keep the file **100% idempotent** so existing deployments can re-run the entire script safely in the Supabase SQL Editor:
  - Use `CREATE TABLE IF NOT EXISTS ...`
  - Add explicit `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...` migration lines for any columns added to existing tables
  - Use `CREATE INDEX IF NOT EXISTS ...`
- Enable Row Level Security (`ALTER TABLE <name> ENABLE ROW LEVEL SECURITY;`) on every new table.
- Update corresponding TypeScript interfaces in [`src/types/index.ts`](./src/types/index.ts).

---

## Coding Standards & Commit Conventions

- **TypeScript Strictness:** `strict: true` is enforced in `tsconfig.json`. Avoid untyped `any` in domain models and public service boundaries.
- **Formatting:** Respect [`.editorconfig`](./.editorconfig) (2-space indentation, UTF-8, LF line endings).
- **Branch Naming:** Create descriptive feature/fix branches off `main`:
  - `feat/airtel-money-parser`
  - `fix/kinyarwanda-debt-pluralization`
  - `test/timezone-day-bounds`
  - `docs/meta-template-setup`
- **Conventional Commits:** Follow [Conventional Commits](https://www.conventionalcommits.org/) for clear git history:
  - `feat: add Airtel Money SMS pre-parser`
  - `fix: preserve negative stock delta on atomic undo`
  - `perf: batch inventory lookups during OCR commit`
  - `test: cover French MoMo outgoing transfer regex`
  - `docs: clarify permanent system user token scopes`

---

## Submitting a Pull Request

1. Sync your branch with the latest `upstream/main`:
   ```bash
   git fetch upstream
   git rebase upstream/main
   ```
2. Ensure all verification checks pass locally:
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
3. Push your branch to your fork and open a Pull Request against `main`.
4. Complete every section of the Pull Request template, noting any `.env.example` or `supabase_schema.sql` updates.

---

## License & Attribution

By contributing to Baza AI, you agree that your contributions will be licensed under the project's [**MIT License with Attribution Requirement**](./LICENSE), retaining visible credit to original author **Sam Musoni (`@nshh123`)**.
