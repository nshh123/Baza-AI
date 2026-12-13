## Summary

<!-- Briefly describe what this PR changes and why. Link any related issue: e.g. Closes #12 -->

## Type of Change

- [ ] 🐛 **Bug fix** (non-breaking change that fixes an issue)
- [ ] ✨ **New feature** (non-breaking change that adds functionality)
- [ ] 🌍 **Localization / SMS corpus** (Kinyarwanda, English, French, or Mobile Money patterns)
- [ ] ⚡ **Performance / Free-tier optimization** (reduces latency, DB roundtrips, or LLM calls)
- [ ] 🧪 **Tests / CI / Refactoring** (no production behavior change)
- [ ] 📖 **Documentation**

## How Was This Tested?

<!-- Describe unit tests added/run (`npm test`) and any local webhook / WhatsApp sandbox testing performed. -->

- [ ] `npm run typecheck` passes cleanly
- [ ] `npm test` passes cleanly
- [ ] `npm run build` compiles without errors

## Architectural & Safety Checklist

- [ ] **No secrets or PII:** `.env` values, real phone numbers, customer names, and real MoMo `TxId`s are completely excluded.
- [ ] **Free-tier discipline:** Interactive button actions and structured SMS pre-parsers remain deterministic where possible; independent DB calls use `Promise.all`.
- [ ] **WhatsApp API limits:** Outbound messages route through `whatsapp.ts` (4096-char chunking + `toWhatsAppFormatting`), and quick-reply buttons use ≤3 buttons with titles ≤20 characters.
- [ ] **Database migrations (if applicable):** Changes in `supabase_schema.sql` are 100% idempotent (`IF NOT EXISTS`) and enable RLS on any new tables.
- [ ] **Environment variables (if applicable):** Any new config keys are documented in `.env.example` and `README.md`.
- [ ] **Attribution license:** Contribution complies with the project's [MIT License with Attribution Requirement](./LICENSE).
