<div align="center">

# 🤖🏪 Baza AI

**A free-tier WhatsApp AI Personal & Rwandan Shop Assistant with bookkeeping, MTN MoMo SMS parsing, *Amadeni* credit tracking, inventory alerts, and long-term memory.**

[![License: MIT with Attribution](https://img.shields.io/badge/License-MIT%20with%20Attribution-blue.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Gemini](https://img.shields.io/badge/Gemini-2.5%20Flash-4285F4?logo=google&logoColor=white)](https://aistudio.google.com)
[![Supabase](https://img.shields.io/badge/Supabase-Free%20Tier-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com)

*Built by [Sam Musoni](https://github.com/nshh123)*

</div>

---

## Overview

Baza AI runs entirely on free-tier infrastructure over WhatsApp and supports **two seamless modes** chosen during onboarding (and switchable anytime):

1. **🏪 Shop Assistant Mode (*Umucuruzi*)** — Designed for Rwandan neighborhood businesses (*boutiques, alimentations, hardware shops, salons*). Tracks **Cash & MTN MoMo sales**, separates **inventory restocking (*kurangura*)** from **operating expenses**, manages **customer credit (*amadeni*)** with ready-to-forward Kinyarwanda/English/French reminders, tracks **hybrid stock levels**, parses **forwarded `M-Money` SMS messages** and **handwritten notebook (*ikaye*) photos**, and sends **7:30 AM Morning Briefs** + **9:00 PM Closing Reports**.
2. **👤 Personal Assistant Mode** — Natural multimodal conversations (text, voice notes, images), autonomous long-term memory, recurring reminders, and daily task lists.

---

## ✨ Key Features

| Feature | Description |
|---|---|
| 🇷🇼 **Multilingual Multimodal** | Understands Kinyarwanda, English, and French across text, voice notes, and images |
| 📩 **MTN MoMo SMS Parsing** | Deterministic regex pre-parser extracts `TxId`, `RWF` amounts, fees, and counterparties with duplicate protection |
| 📸 **Notebook (*Ikaye*) OCR Staging** | Extracts multi-line handwritten sales/debts from photos and previews them with `✅ Confirm` / `❌ Cancel` buttons |
| 💰 **Separated RWF Cashflow** | Tracks Cash Sales, MoMo Sales, Debt Repayments, Stock Purchases (*Kurangura*), and Operating Expenses separately |
| 📒 ***Amadeni* (Customer Credit)** | Tracks full/partial repayments, due dates, and generates polite ready-to-forward WhatsApp reminders |
| 📦 **Hybrid Stock & Low Alerts** | Auto-deducts stock when tracked items are named, while still allowing quick lump-sum sales during rush hour |
| ↩️ **One-Tap Atomic Undo** | Voids accidental entries and cleanly restores any linked stock counts or customer debt balances |
| ☀️🌙 **Proactive Shop Rituals** | 7:30 AM Morning Brief (low stock + due debts) and 9:00 PM Closing Summary |

---

## 📁 Project Structure

```
baza-ai/
├── src/
│   ├── index.ts                   # Express server, webhook & external cron endpoints
│   ├── controllers/
│   │   └── webhook.ts             # Signature verification, onboarding, deterministic button actions
│   ├── services/
│   │   ├── gemini.ts              # Dual-mode conversation engine (Personal + Shop tools)
│   │   ├── shop.ts                # Shop ledger, amadeni, hybrid inventory, batch staging & atomic undo
│   │   ├── supabase.ts            # Core user, memory, task, reminder & dedup DB access
│   │   ├── digest.ts              # Personal 8 AM digest + Shop 7:30 AM brief & 9 PM closing report
│   │   ├── whatsapp.ts            # Meta Graph API (chunked text, buttons, templates, typing, media)
│   │   └── scheduler.ts           # Cron orchestrator
│   ├── utils/
│   │   ├── momoParser.ts          # Deterministic MTN Rwanda M-Money SMS extractor (EN / RW / FR)
│   │   ├── formatting.ts          # WhatsApp normalizer + multilingual RWF report/debt/stock formatters
│   │   └── timezone.ts            # DST-safe local day bounds & schedule helpers
│   └── types/
│       └── index.ts               # Shared TypeScript interfaces
├── supabase_schema.sql            # Complete Postgres schema (safe to re-run on existing projects)
├── .env.example                   # Environment variable template
└── package.json
```

---

## 🚀 Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure `.env`:** Copy `.env.example` to `.env` and fill in your Meta WhatsApp Cloud API, Google AI Studio (`GEMINI_API_KEY`, optional `GEMINI_MODEL=gemini-2.5-flash`), and Supabase credentials.
3. **Apply Database Schema:** Run `supabase_schema.sql` in the **Supabase SQL Editor** (includes safe `IF NOT EXISTS` migrations for existing deployments).
4. **Run locally:**
   ```bash
   npm run dev      # Development mode with hot reload
   npm run build    # Compile TypeScript -> dist/
   npm start        # Run production build
   ```

---

## 📄 License

Licensed under the **MIT License with Attribution Requirement** — see [LICENSE](./LICENSE). Any use or derivative must include visible credit to **Sam Musoni** as the original author.
