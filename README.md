<div align="center">

# 🤖 Baza AI

**A fully free-tier WhatsApp AI personal assistant with long-term memory, reminders, and task management.**

[![License: MIT with Attribution](https://img.shields.io/badge/License-MIT%20with%20Attribution-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini](https://img.shields.io/badge/Gemini-2.0%20Flash-4285F4?logo=google&logoColor=white)](https://aistudio.google.com)
[![Supabase](https://img.shields.io/badge/Supabase-Free%20Tier-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)

*Built by [Sam Musoni](https://github.com/nshh123)*

</div>

---

## Overview

Baza AI is a production-ready WhatsApp assistant that runs entirely on free-tier infrastructure — no paid APIs, no paid hosting. It carries on natural conversations over WhatsApp, remembers facts about its users over time, manages daily tasks, and fires reminders at the right moment, all driven by Gemini 2.0 Flash's function-calling capabilities.

---

## ✨ Features

| Feature | Description |
|---|---|
| 💬 **Natural Conversation** | Understands text messages and voice notes over WhatsApp |
| 🧠 **Long-Term Memory** | Autonomously decides when to save preferences, goals, or facts — recalls them in future sessions |
| ⏰ **Reminders** | Schedule reminders in plain language; a background job dispatches them at exactly the right time |
| ✅ **Daily Task List** | Add, complete, and review tasks through natural conversation |
| 🔄 **Conversation History** | Recent turns are injected as context, keeping replies coherent across a session |
| 🔒 **Secure by Default** | HMAC-SHA256 webhook signature verification, atomic deduplication for messages and reminders |

---

## 🏗️ Architecture

```
WhatsApp User
      │
      ▼
Meta Cloud API  ──POST──▶  /webhook  (Express)
                               │
                               ├─ 1. Verify X-Hub-Signature-256 (HMAC-SHA256)
                               ├─ 2. Atomically claim message ID (idempotency)
                               ├─ 3. Fetch user profile, memories, history & tasks (Supabase)
                               ├─ 4. Run Gemini 2.0 Flash with tool declarations:
                               │       save_memory · create_reminder · add_task · get_daily_plan
                               └─ 5. Persist tool calls + conversation turn → reply via Meta API
```

> [!NOTE]
> On free-tier hosts that sleep when idle, the internal `node-cron` tick can't fire while the process is suspended. An external scheduler (e.g. cron-job.org) hits `POST /cron/check-reminders` every minute, which both wakes the host *and* triggers reminder dispatch in one request.

### Tech Stack

| Layer | Technology |
|---|---|
| **Runtime** | Node.js 18+ · TypeScript 5.x · Express |
| **AI / NLU** | Gemini 2.0 Flash (`@google/genai`) with function calling |
| **Database** | Supabase (Postgres, free tier) |
| **Messaging** | Meta WhatsApp Cloud API |
| **Scheduling** | `node-cron` + external cron trigger |

---

## 📁 Project Structure

```
baza-ai/
├── src/
│   ├── index.ts                   # Express app, middleware, route wiring, scheduler startup
│   ├── controllers/
│   │   └── webhook.ts             # Meta webhook verification, signature check, message routing
│   ├── services/
│   │   ├── gemini.ts              # Conversation engine and tool declarations
│   │   ├── supabase.ts            # All database access (users, memory, tasks, reminders, dedup)
│   │   ├── whatsapp.ts            # Send messages / download media via Meta Graph API
│   │   └── scheduler.ts           # Cron job that dispatches due reminders
│   └── types/
│       └── index.ts               # Shared TypeScript types (DB rows, webhook payloads)
├── supabase_schema.sql            # Postgres schema — run this in the Supabase SQL Editor
├── .env.example                   # Environment variable template
└── package.json
```

---

## 🚀 Getting Started

### Prerequisites

- **Node.js 18+**
- A [Supabase](https://supabase.com) project (free tier is sufficient)
- A [Google AI Studio](https://aistudio.google.com) API key (Gemini 2.0 Flash)
- A Meta developer app with the **WhatsApp** product configured ([developers.facebook.com](https://developers.facebook.com))

### 1 — Install Dependencies

```bash
npm install
```

### 2 — Configure Environment Variables

Copy `.env.example` to `.env` and fill in every value:

| Variable | Description | Where to Get It |
|---|---|---|
| `PORT` | Local server port (default `3000`) | Set manually; omit in production — hosts inject their own |
| `META_VERIFY_TOKEN` | Arbitrary string for webhook handshake | Choose any secret string |
| `CRON_SECRET` | Guards `POST /cron/check-reminders` | Choose any secret string |
| `META_WHATSAPP_TOKEN` | WhatsApp access token | Meta app → WhatsApp → API Setup |
| `META_PHONE_NUMBER_ID` | Your WhatsApp phone number ID | Meta app → WhatsApp → API Setup |
| `META_APP_SECRET` | Used for HMAC signature verification | Meta app → App Settings → Basic |
| `GEMINI_API_KEY` | Gemini API key | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| `SUPABASE_URL` | Your Supabase project URL | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (not the anon key) | Supabase → Settings → API |

### 3 — Apply the Database Schema

Open the **SQL Editor** in your Supabase project dashboard and run the contents of `supabase_schema.sql`.

### 4 — Expose Your Local Server

Meta requires a public HTTPS URL to deliver webhook events. Use a tunnel for local development:

```bash
cloudflared tunnel --url http://localhost:3000
```

### 5 — Configure the Meta Webhook

In your Meta app dashboard, go to **WhatsApp → Configuration**:

- **Callback URL:** `https://<your-tunnel-url>/webhook`
- **Verify Token:** same value as `META_VERIFY_TOKEN`
- **Subscribed Fields:** `messages`

> [!IMPORTANT]
> The WhatsApp Business Account (WABA) must be explicitly subscribed to *your* app. The guided quick-start flow sometimes skips this. See [Troubleshooting](#-troubleshooting) below.

---

## 🧪 Running the App

```bash
npm run dev      # Development mode — auto-restarts on file changes
npm run build    # Compile TypeScript → dist/
npm start        # Run the compiled build
```

---

## ☁️ Deployment

### Host the Server

[Render](https://render.com) (free tier) works well out of the box:

| Setting | Value |
|---|---|
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Environment Variables | All variables from the table above, except `PORT` |

Once deployed, update the Meta webhook Callback URL to your host's permanent URL (e.g. `https://your-app.onrender.com/webhook`).

### Keep Reminders Firing During Sleep

Free-tier hosts spin down after inactivity, pausing the internal cron tick. An external scheduler keeps things alive:

1. Sign up at [cron-job.org](https://cron-job.org) (free, supports 1-minute intervals).
2. Create a job pointing to `POST https://your-app.onrender.com/cron/check-reminders`.
3. Under the **Advanced** tab, add the header `x-cron-secret: <your CRON_SECRET value>`.

> [!TIP]
> Each reminder is **atomically claimed** (a conditional `pending → sent` update) before it's sent, so overlapping cron runs from a slow cold-start can never double-fire the same reminder. A failed send reverts the claim back to `pending` for the next tick.

---

## 🔐 Security

- **Webhook Signature Verification** — every `POST /webhook` is validated against Meta's `X-Hub-Signature-256` header (HMAC-SHA256 over the raw body, keyed with `META_APP_SECRET`). Requests without a valid signature are rejected with `401`.
- **Message Deduplication** — Meta retries unconfirmed deliveries. Each message ID is atomically claimed in `processed_messages` before processing, so retries are silently discarded.
- **Reminder Deduplication** — reminders use the same atomic-claim pattern to prevent double-sending under overlapping cron runs.

> [!CAUTION]
> Never run in production with `META_APP_SECRET` unset. Without it, signature verification is skipped entirely and the webhook endpoint is unauthenticated.

---

## 🔑 Generating a Permanent WhatsApp Token

The token from the "Try it out" quick-start expires after **24 hours**. For production, generate a permanent one via a System User:

1. Go to [business.facebook.com/settings](https://business.facebook.com/settings) → **Users → System Users**.
2. Add a System User with the **Admin** role.
3. Click **Add Assets** → assign your app *and* your WhatsApp Business Account (full control).
4. Click **Generate New Token** → select your app → check `whatsapp_business_messaging` and `whatsapp_business_management` → set expiration to **Never**.
5. Copy the token into `META_WHATSAPP_TOKEN`. It won't expire unless manually revoked.

---

## 🛠️ Troubleshooting

**Webhook verifies but no messages arrive**

The WhatsApp Business Account may be subscribed to a different app — a known quirk of the quick-start flow. Check:

```bash
curl "https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps" \
  -H "Authorization: Bearer <META_WHATSAPP_TOKEN>"
```

If your app isn't listed, subscribe it:

```bash
curl -X POST "https://graph.facebook.com/v21.0/<WABA_ID>/subscribed_apps" \
  -H "Authorization: Bearer <META_WHATSAPP_TOKEN>"
```

---

## 📄 License

This project is licensed under the **MIT License with Attribution Requirement**.  
See the [LICENSE](./LICENSE) file for full terms.

Any use or derivative of this project must include visible credit to **Sam Musoni** as the original author.

---

<div align="center">

Made with ☕ by [Sam Musoni](https://github.com/nshh123)

</div>
