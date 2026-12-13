<div align="center">

<img src="./assets/logo.svg" alt="Baza AI" width="104" height="104" />

# Baza AI

### Multimodal WhatsApp AI Personal Assistant & Rwandan Micro-Commerce Bookkeeping Engine

*Engineered to run 100% on free-tier infrastructure — bridging conversational AI, MTN Mobile Money parsing, handwritten notebook OCR, and proactive daily rituals directly inside WhatsApp.*

[![CI](https://github.com/nshh123/Baza-AI/actions/workflows/ci.yml/badge.svg)](https://github.com/nshh123/Baza-AI/actions/workflows/ci.yml)
[![License: MIT with Attribution](https://img.shields.io/badge/License-MIT%20with%20Attribution-2563EB.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Google Gemini](https://img.shields.io/badge/Google%20Gemini-Multimodal%20Tools-4285F4?logo=google&logoColor=white)](https://aistudio.google.com)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)
[![WhatsApp Cloud API](https://img.shields.io/badge/Meta%20Cloud%20API-v21.0-25D366?logo=whatsapp&logoColor=white)](https://developers.facebook.com/docs/whatsapp/cloud-api)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](./CONTRIBUTING.md)

[Overview](#-overview) · [Dual Modes](#-dual-mode-capabilities) · [Architecture](#️-system-architecture) · [Engineering Highlights](#-engineering-highlights) · [Quick Start](#-quick-start-local-development) · [Deployment](#️-zero-cost-production-deployment) · [Contributing](#-contributing) · [License](#-license--attribution)

</div>

---

## 🌍 Overview

Across Rwanda and East Africa, neighborhood merchants (*boutiques, alimentations, hardware stores, pharmacies, and salons*) juggle physical cash drawers, MTN Mobile Money (`M-Money`) SMS notifications, wholesale inventory restocks (*kurangura*), and informal customer credit (*amadeni*) across paper notebooks (*amakaye*)—all while already running customer relationships on WhatsApp.

**Baza AI** turns a standard WhatsApp chat into a resilient, zero-install operational workspace supporting **Kinyarwanda (`rw`)**, **English (`en`)**, and **French (`fr`)** across **text, voice notes, images, forwarded SMS receipts, and interactive buttons**.

During first-contact onboarding (and switchable at any time), each user selects between two purpose-built operating modes:

| Mode | Target User | Core Focus |
|---|---|---|
| **🏪 Shop Assistant (*Umucuruzi*)** | Micro-merchants & neighborhood shops | Separated Cash/MoMo RWF accounting, `M-Money` SMS parsing, *amadeni* credit book, hybrid stock tracking, *ikaye* photo OCR staging, atomic undo, `07:30` Morning Briefs & `21:00` Closing Reports |
| **👤 Personal Assistant** | Everyday WhatsApp users, students & professionals | Multimodal Q&A (voice, photo OCR/problem-solving, text), autonomous long-term memory, daily task planning, one-time & recurring reminders, and `08:00` Morning Digests |

---

## ✨ Dual-Mode Capabilities

### 🏪 1. Shop Assistant Mode (*Umucuruzi*)

- **Separated RWF Cashflow Accounting** — Cleanly distinguishes **Cash Sales**, **MTN MoMo Sales**, **Debt Repayments (*Kwishyura ideni*)**, **Inventory Restocking (*Kurangura*)**, **Operating Expenses (*Depanse*)**, and **MoMo Transaction Fees** so drawer cash and wallet balances reconcile accurately.
- **Deterministic MTN `M-Money` SMS Pre-Parser** — Regex extraction (`src/utils/momoParser.ts`) parses single or bulk-pasted English, Kinyarwanda, and French MTN Rwanda SMS notifications—capturing `TxId`, `RWF` amounts, fees, counterparties, and post-transaction balances with database-enforced duplicate protection.
- **Handwritten Notebook (*Ikaye*) OCR with Two-Phase Commit** — Photographing a day's paper ledger extracts multi-line sales, expenses, and debts into a staged batch preview (`pending_batches`) with interactive `✅ Confirm` and `❌ Cancel` buttons before anything touches the books.
- ***Amadeni* (Customer Credit) Lifecycle** — Records full or partial credit sales, tracks promised due dates, processes partial repayments across Cash or MoMo, and generates culturally polite, ready-to-forward WhatsApp payment reminders in Kinyarwanda, English, or French.
- **Hybrid Inventory & Low-Stock Alerts** — Automatically deducts or adds stock when tracked items are named (e.g., *Umuceri*, *Isukari*, *Amavuta*), while still permitting rapid lump-sum sales during rush hour without blocking the merchant.
- **One-Tap Atomic Undo** — Voids accidental ledger entries in a single tap (`↩️ Undo`) and automatically reverses any linked inventory deltas or customer debt balances.
- **Proactive Shop Rituals** — Delivers a **7:30 AM Morning Brief** (items to restock, *amadeni* due today, plus ready-to-forward customer reminders) and a **9:00 PM Closing Report** in the merchant's preferred language.

### 👤 2. Personal Assistant Mode

- **Multimodal Understanding** — Transcribes and acts on WhatsApp voice notes, solves questions or extracts text directly from captionless photos, and converses naturally across Kinyarwanda, English, and French.
- **Autonomous Long-Term Memory** — Persists personal facts, preferences, contacts, and goals (`save_memory`) and injects relevant context into future sessions automatically.
- **Daily Task & Agenda Management** — Tracks pending tasks with optional local deadlines (`add_task`, `complete_task`, `get_daily_plan`) accessible via deterministic quick-reply buttons.
- **Time-Zone-Aware One-Time & Recurring Reminders** — Schedules `daily`, `weekly`, `monthly`, or single-shot WhatsApp notifications in the user's IANA timezone (`Africa/Kigali` default, conversationally adjustable).
- **Proactive 8:00 AM Daily Digest** — Sends a tailored morning summary of active tasks and upcoming reminders (intelligently skipped on quiet days so users never receive empty noise).

### 💬 Real-World Interaction Examples

| Input Modality | Example User Message | Baza AI Action |
|---|---|---|
| 🎤 **Voice / Text (RW)** | *"Nagurishije imifuka 2 y'umuceri kuri 50,000 RWF cash, kandi Eric yafashe isukari ya 4,000 ku ideni azishyura ku wa gatanu"* | Records `50,000 RWF` cash sale, deducts `2 sacks` of rice from stock, and logs a `4,000 RWF` debt for **Eric** due Friday |
| 📩 **Forwarded MoMo SMS** | `You have received 15,500 RWF from JEAN CLAUDE N. ... Financial Transaction Id: 98765432101.` | Deterministically extracts `15,500 RWF` MoMo inflow + `TxId`, checks duplicate index, and logs MoMo sale |
| 📸 **Photo (*Ikaye* Page)** | *[Photo of handwritten daily sales & debts notebook]* | Stages all extracted lines into `pending_batches` and replies with an itemized RWF preview + `✅ Emeza` / `❌ Hagarika` buttons |
| 👤 **Personal Voice/Text** | *"Remind me every weekday morning at 7am to review yesterday's supplier invoices"* | Schedules recurring reminder in user's local timezone + attaches instant `⏰ My Reminders` button |

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    WA["📱 WhatsApp User\n(Text · Voice · Photo · MoMo SMS · Button)"]
    META["Meta WhatsApp Cloud API\n(v21.0 Graph & Webhooks)"]
    CRON["⏱️ External Cron (cron-job.org)\n+ Internal node-cron"]

    subgraph SERVER["🚀 Baza AI Server (Node.js · Express · TypeScript)"]
        SIG["HMAC-SHA256 Verifier\n(X-Hub-Signature-256)"]
        T0["⚡ T+0ms Parallel Ingestion\n• Instant Typing Indicator\n• Atomic Message Dedup\n• User Hydration & Media Fetch"]
        ROUTER{"Deterministic\nFast-Path?"}
        BTN["🔘 Button Controller\n(Zero-LLM Reports, Stock,\nDebts, Batch Commit, Undo)"]
        MOMO["📩 Regex MoMo Parser\n(EN / RW / FR M-Money\nTxId & Fee Extractor)"]
        GEMINI["🧠 Multimodal Gemini Engine\n(16 Personal & Shop Tools\n+ Retry & Model Fallback)"]
        FMT["✨ Output Normalizer\n• Markdown → WhatsApp Syntax\n• 4096-Char Smart Chunker"]
        SCHED["☀️ Proactive Digest & Reminder Engine\n• 07:30 Shop Brief & 21:00 Closing\n• 08:00 Personal Digest & Due Reminders\n• Template → Plain-Text Fallback"]
    end

    DB[("🗄️ Supabase PostgreSQL\n(11 RLS-Protected Tables)")]

    WA <-->|"Messages & Templates"| META
    META -->|"POST /webhook"| SIG --> T0 --> ROUTER
    ROUTER -->|"Interactive Button"| BTN
    ROUTER -->|"Text / Voice / Image"| MOMO --> GEMINI
    BTN --> FMT
    GEMINI --> FMT
    FMT -->|"Graph API Reply"| META

    CRON -->|"POST /cron/check-reminders\n(x-cron-secret)"| SCHED
    T0 <--> DB
    BTN <--> DB
    GEMINI <--> DB
    SCHED <--> DB
    SCHED -->|"Utility / Marketing Template"| META
```

---

## 🔬 Engineering Highlights

1. **Sub-Millisecond (`T+0ms`) Typing Feedback & Parallel Hydration**
   - Upon webhook arrival, `handleWebhookEvent` immediately fires Meta's `typing_indicator` in parallel (`Promise.all`) alongside `claimMessageId`, `getOrCreateUser`, and media buffer streaming—followed by parallelized Supabase context reads (`memories`, `conversations`, `tasks`, `reminders`, `shop`, `inventory`, `debts`).
2. **Free-Tier Quota Preservation ("Deterministic First")**
   - Tapping quick-reply buttons (`📊 Raporo`, `📒 Amadeni`, `📦 Stock`, `📋 Daily Plan`, `↩️ Undo`, `✅ Confirm`) bypasses Gemini completely, executing direct Supabase reads/mutations for near-instant responses and zero LLM token consumption.
3. **End-to-End Idempotency & Cold-Start Race Protection**
   - **Webhooks:** `processed_messages` (`UNIQUE(message_id)`) atomically drops duplicate Meta webhook retries before any side effect occurs.
   - **Cron Overlapping:** Free-tier hosts (such as Render) experience multi-second cold starts that can overlap 1-minute external cron triggers. `claimReminder`, `claimDigestSlot`, `claimShopMorningBriefSlot`, and `claimShopClosingReportSlot` perform conditional atomic database claims (`UPDATE ... WHERE status = 'pending'`) so reminders and reports never double-send.
   - **MoMo Deduplication:** A partial unique index (`idx_shop_tx_momo_unique` on `(shop_id, momo_tx_id) WHERE status = 'active'`) prevents double-counting forwarded Mobile Money receipts while allowing re-entry if voided.
4. **Resilient Multimodal Inference & WhatsApp Sanitization**
   - `generateContentWithRetry` absorbs transient free-tier `503 UNAVAILABLE` spikes via linear backoff and automatically falls back to `gemini-flash-lite-latest` on `404` model deprecations.
   - `toWhatsAppFormatting` normalizes Markdown `**bold**`, `__bold__`, and nested `* ` / `- ` bullets into native WhatsApp syntax, while `sendWhatsAppMessage` splits responses exceeding Meta's hard `4096`-character limit at clean newline/word boundaries.
5. **24-Hour Messaging Window Compliance**
   - Business-initiated reminders and morning/evening reports outside Meta's 24-hour customer service window automatically attempt approved WhatsApp templates (`reminder_notification`, `daily_digest`) and gracefully fall back to plain text inside active windows or sandbox environments.

*(For the complete chronological engineering journal from initial prototype to Meta Business Verification and production cutover, read [**`WALKTHROUGH.md`**](./WALKTHROUGH.md).)*

---

## 🛠️ Tech Stack & Free-Tier Blueprint

| Layer | Technology | Free-Tier Production Role |
|---|---|---|
| **Runtime & Language** | Node.js `18+` · TypeScript `5.7` · Express `4` | Strict-typed HTTP webhook & cron server |
| **AI & Multimodal Engine** | Google Gemini (`@google/genai`) | Audio, image OCR, multilingual chat & 16 function-calling tools via Google AI Studio free tier |
| **Database** | Supabase (PostgreSQL + `pgvector` ready) | 11 relational tables with Row Level Security (RLS) & atomic state claims |
| **Messaging Transport** | Meta WhatsApp Cloud API (`v21.0`) | Official server-hosted WhatsApp Business messaging, media, buttons & templates |
| **Compute & Wake Scheduler** | Render Web Service + `cron-job.org` | Auto-deploying container awakened every 60s via authenticated `POST /cron/check-reminders` |
| **Testing & CI** | Node Native Test Runner (`node:test`) + GitHub Actions | Zero-dependency unit tests & automated matrix verification on Node `20.x` and `22.x` |

---

## 🗄️ Database Schema Overview

All DDL and safe `IF NOT EXISTS` migrations live in a single idempotent script: [`supabase_schema.sql`](./supabase_schema.sql).

| Domain | Table | Purpose |
|---|---|---|
| **Core & Personal** | `users` | Phone identity, `mode` (`personal` / `shop`), `preferred_language` (`rw` / `en` / `fr`), IANA `timezone`, digest watermark |
| | `conversations` | Rolling conversational context turns (`user` / `model` / `system`) |
| | `memories` | Long-term facts, preferences, and supplier/business notes |
| | `tasks` | Daily agenda items (`pending` / `in_progress` / `completed`) & deadlines |
| | `reminders` | One-time and recurring (`daily` / `weekly` / `monthly`) scheduled alerts |
| | `processed_messages` | Atomic Meta webhook `message_id` deduplication ledger |
| **Shop (*Umucuruzi*)** | `shops` | Shop profile, `RWF` currency, customizable Morning Brief (`07:30`) & Closing (`21:00`) schedules |
| | `shop_transactions` | Active/voided ledger for `sale`, `stock_purchase`, `expense`, and `debt_payment` (`cash` / `momo` / `credit`) |
| | `customer_debts` | *Amadeni* credit book tracking original vs. remaining RWF balances, items, and due dates |
| | `inventory_items` | Hybrid tracked products, units (`kg`, `pcs`, `liters`, `sacks`), stock counts, thresholds & unit margins |
| | `pending_batches` | Expiring two-phase staging payloads for *ikaye* photo OCR and bulk MoMo SMS confirmation |

---

## 📁 Project Structure

```text
Baza-AI/
├── .github/
│   ├── ISSUE_TEMPLATE/            # Structured Bug Report & Feature Request forms
│   ├── workflows/ci.yml           # Automated Typecheck, Test & Build CI pipeline
│   ├── CODEOWNERS                 # Default PR review routing
│   ├── PULL_REQUEST_TEMPLATE.md   # Architectural & free-tier PR checklist
│   └── dependabot.yml             # Grouped weekly dependency maintenance
├── assets/logo.svg                # Vector brand icon
├── src/
│   ├── index.ts                   # Express server, rawBody capture, /webhook & /cron routes
│   ├── controllers/
│   │   └── webhook.ts             # HMAC verification, T+0ms ingestion, onboarding & button actions
│   ├── services/
│   │   ├── gemini.ts              # Dual-mode multimodal LLM engine & 16 tool declarations
│   │   ├── shop.ts                # Shop ledger, amadeni, hybrid stock, OCR staging & atomic undo
│   │   ├── supabase.ts            # Core user, memory, task, reminder & atomic claim persistence
│   │   ├── digest.ts              # 08:00 Personal Digest + 07:30 Shop Brief & 21:00 Closing Report
│   │   ├── whatsapp.ts            # Meta Cloud API client (chunked text, buttons, templates, media)
│   │   └── scheduler.ts           # Unified cron orchestrator
│   ├── utils/
│   │   ├── momoParser.ts          # Deterministic MTN Rwanda M-Money SMS parser (EN / RW / FR)
│   │   ├── formatting.ts          # WhatsApp sanitizer & trilingual RWF report/reminder builders
│   │   └── timezone.ts            # DST-safe Intl local date, hour & UTC day-bound calculators
│   └── types/
│       └── index.ts               # Strict shared TypeScript domain models
├── tests/                         # Native Node.js unit test suite (MoMo SMS, formatting, timezone)
├── supabase_schema.sql            # Complete idempotent PostgreSQL schema & indexes
├── WALKTHROUGH.md                 # End-to-end production engineering & debugging log
├── CONTRIBUTING.md                # Contributor workflow & architectural guardrails
├── CODE_OF_CONDUCT.md             # Contributor Covenant v2.1
├── SECURITY.md                    # Responsible vulnerability disclosure policy
├── LICENSE                        # MIT License with Attribution Requirement
└── .env.example                   # Documented environment variable template
```

---

## 🚀 Quick Start (Local Development)

### 1. Prerequisites

- **Node.js** `v18.0.0+` (`v20` or `v22` LTS recommended) and **npm**
- A free **[Supabase](https://supabase.com)** project
- A free **[Google AI Studio](https://aistudio.google.com/apikey)** API key
- A **[Meta Developer App](https://developers.facebook.com)** configured with the **WhatsApp** product

### 2. Clone & Install

```bash
git clone https://github.com/nshh123/Baza-AI.git
cd Baza-AI
npm install
```

### 3. Provision the Database

Open your Supabase project's **SQL Editor**, paste the entire contents of [`supabase_schema.sql`](./supabase_schema.sql), and click **Run**.

### 4. Configure Environment Variables

Copy the template and populate your credentials:

```bash
cp .env.example .env
```

| Variable | Required | Description |
|---|---|---|
| `PORT` | Optional | HTTP server port (defaults to `3000`; automatically injected on Render) |
| `META_VERIFY_TOKEN` | **Yes** | Arbitrary secret string matched during Meta's `GET /webhook` verification handshake |
| `META_WHATSAPP_TOKEN` | **Yes** | Meta Graph API bearer token (permanent System User token recommended for production) |
| `META_PHONE_NUMBER_ID` | **Yes** | WhatsApp Business Phone Number ID from **Meta App -> WhatsApp -> API Setup** |
| `META_APP_SECRET` | **Yes** | App Secret from **App Settings -> Basic** used to validate `X-Hub-Signature-256` payloads |
| `GEMINI_API_KEY` | **Yes** | API key from [Google AI Studio](https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | Optional | Primary Gemini model (defaults to `gemini-3.5-flash-lite`; auto-falls back to `gemini-flash-lite-latest`) |
| `SUPABASE_URL` | **Yes** | Your Supabase project REST URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Yes** | Server-side Supabase `service_role` secret key (**never** expose client-side) |
| `CRON_SECRET` | **Yes** | High-entropy shared secret verified against the `x-cron-secret` header on `POST /cron/check-reminders` |

### 5. Run & Verify

```bash
npm run dev         # Start hot-reloading development server on http://localhost:3000
npm run typecheck   # Verify strict TypeScript types
npm test            # Execute unit tests (MoMo parser, formatting, timezones)
npm run build       # Compile production JavaScript to dist/
```

### 6. Connect Meta Webhooks Locally

Expose local port `3000` over HTTPS without creating an account using [Cloudflare Quick Tunnels](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/):

```bash
cloudflared tunnel --url http://localhost:3000
```

1. In the Meta App Dashboard, navigate to **Webhooks**, select **WhatsApp Business Account** from the object dropdown, and set:
   - **Callback URL:** `https://<your-tunnel>.trycloudflare.com/webhook`
   - **Verify Token:** *(your `META_VERIFY_TOKEN`)*
2. Subscribe to the **`messages`** webhook field.
3. *(Troubleshooting tip)* If Meta's sandbox test number verifies the webhook but inbound messages do not arrive, ensure your WABA is subscribed to your app via the Graph API:
   ```bash
   curl -X POST "https://graph.facebook.com/v21.0/<YOUR_WABA_ID>/subscribed_apps" \
     -H "Authorization: Bearer <META_WHATSAPP_TOKEN>"
   ```

---

## ☁️ Zero-Cost Production Deployment

1. **Deploy Compute (Render Free Web Service):**
   - Connect your GitHub fork/repository to [Render](https://render.com).
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - Add all environment variables from `.env` (omit `PORT`).
   - Update your Meta Webhook Callback URL to `https://<your-service>.onrender.com/webhook`.
2. **Generate a Permanent Meta Token:**
   - In **Meta Business Settings -> Users -> System Users**, create a System User, assign your App and WhatsApp Business Account, and generate a non-expiring token scoped to `whatsapp_business_messaging` and `whatsapp_business_management`.
3. **Configure Cold-Start-Proof Cron (`cron-job.org`):**
   - Create a free 1-minute job targeting `POST https://<your-service>.onrender.com/cron/check-reminders` with header `x-cron-secret: <YOUR_CRON_SECRET>`.
   - Each request simultaneously keeps/wakes the free instance and dispatches any due reminders, morning briefs, or closing reports.
4. *(Optional, for >24h Business-Initiated Delivery)* Create Utility/Marketing templates named `reminder_notification` (`{{reminder_message}}`) and `daily_digest` (`{{digest_body}}`) in WhatsApp Manager. Baza AI adopts them automatically once approved.

---

## 🗺️ Roadmap & Open Contribution Areas

We actively welcome community contributions across engineering, localization, and testing! High-impact areas open for contributors include:

- [ ] **Airtel Money Rwanda SMS Support** — Extend `src/utils/momoParser.ts` (or a unified mobile-money parser) to deterministically parse Airtel Money inflows, outflows, and fees alongside MTN `M-Money`.
- [ ] **Expanded Kinyarwanda & French Test Corpus** — Broaden unit tests for regional merchant phrasing, mixed-language code-switching, and *ikaye* handwriting layouts.
- [ ] **Weekly & Monthly Shop Profit Trends** — Add on-demand weekly/monthly comparative summaries and CSV/PDF ledger exports deliverable directly as WhatsApp documents.
- [ ] **Multi-Staff Shop Roles (`v2`)** — Allow a shop owner to authorize cashier phone numbers that can log sales without viewing full profit reports or voiding entries.
- [ ] **Semantic Long-Term Memory (`pgvector`)** — Upgrade `memories` retrieval from recency-based injection to embedding similarity search (`vector` extension is already enabled in `supabase_schema.sql`).
- [ ] **Optional Voice Note Replies (TTS)** — Support spoken Kinyarwanda/English/French audio summaries for merchants working hands-free.

---

## 🤝 Contributing

Contributions of all sizes—from fixing a typo in a Kinyarwanda prompt to implementing a new shop capability—are warmly welcomed!

1. Read our [**Contributing Guide (`CONTRIBUTING.md`)**](./CONTRIBUTING.md) for local setup, signed-webhook simulation, and free-tier architectural guardrails.
2. Uphold our [**Code of Conduct (`CODE_OF_CONDUCT.md`)**](./CODE_OF_CONDUCT.md).
3. Report security issues privately per our [**Security Policy (`SECURITY.md`)**](./SECURITY.md).
4. Browse [open issues](https://github.com/nshh123/Baza-AI/issues) or propose an enhancement using our issue templates.

---

## 📄 License & Attribution

Distributed under the [**MIT License with Attribution Requirement**](./LICENSE).

> **Attribution Notice:** You are free to use, modify, self-host, and build upon Baza AI (commercially or non-commercially), provided that **clear and visible credit to original author [Sam Musoni (`@nshh123`)](https://github.com/nshh123)** is retained in documentation, user interfaces (where applicable), or publications as specified in [`LICENSE`](./LICENSE).

---

<div align="center">

**Built with care in Kigali, Rwanda 🇷🇼 by [Sam Musoni](https://github.com/nshh123)**

*If Baza AI inspires your work or helps your community, consider starring ⭐ the repository and sharing it with fellow builders!*

</div>
