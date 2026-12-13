# Security Policy

Baza AI handles real-world business ledgers, Mobile Money notifications, personal reminders, and authenticated Meta WhatsApp Cloud API webhooks. Security and user privacy are treated as first-class engineering requirements.

---

## Supported Versions

Only the latest code on the `main` branch (and active `1.x` releases) receives security patches.

| Version | Supported |
|---|---|
| `1.0.x` (`main`) | ✅ Active support |
| `< 1.0` | ❌ Unsupported |

---

## Reporting a Vulnerability

**Please do NOT report security vulnerabilities through public GitHub Issues, Discussions, or Pull Requests.**

If you discover a potential vulnerability—such as a webhook signature bypass, cron authentication flaw, cross-tenant data leak, prompt-injection privilege escalation, or exposed credential—please report it privately:

- **Email:** [nshutisam61@gmail.com](mailto:nshutisam61@gmail.com)
- **Subject Line:** `[SECURITY] Baza AI — <short summary>`
- **GitHub Private Vulnerability Reporting:** If enabled on the [Security tab](https://github.com/nshh123/Baza-AI/security), you may also submit an advisory directly through GitHub.

### What to Include

1. A clear description of the vulnerability and its potential impact.
2. Affected file(s), endpoint(s), or function(s) (e.g., `src/controllers/webhook.ts`).
3. Minimal step-by-step reproduction instructions or proof-of-concept payload.
4. Any suggested remediation if you already have one in mind.

### Response Timeline

- **Acknowledgment:** Within **48 hours** of receipt.
- **Triage & Assessment:** Within **5 business days**.
- **Patch & Coordinated Disclosure:** Critical fixes are prioritized immediately; reporters who wish to be credited will be acknowledged in the release notes once the fix is deployed.

---

## Built-In Security Controls & Deployment Best Practices

If you are self-hosting or contributing to Baza AI, ensure all of the following safeguards remain active:

1. **Meta Webhook HMAC Verification (`META_APP_SECRET`)**
   - `verifyWebhookSignature` in `src/controllers/webhook.ts` validates Meta's `X-Hub-Signature-256` header against the raw request buffer (`req.rawBody`) using `crypto.timingSafeEqual`.
   - Always configure `META_APP_SECRET` in production; running without it disables signature checks and logs a warning intended solely for isolated local debugging.
2. **Authenticated External Cron Trigger (`CRON_SECRET`)**
   - `POST /cron/check-reminders` rejects requests (`401 Unauthorized`) unless `CRON_SECRET` is configured and matched via the `x-cron-secret` header. Use a high-entropy random secret (`32+` bytes).
3. **Server-Only Supabase Service Role Key**
   - `SUPABASE_SERVICE_ROLE_KEY` bypasses Row Level Security (RLS) by design for backend webhook processing. Never expose it to browser clients, logs, or client-side bundles. All tables in `supabase_schema.sql` have RLS enabled by default so accidental `anon` key exposure denies access.
4. **Data & Contributor Privacy**
   - When submitting Mobile Money SMS samples or *ikaye* notebook test fixtures in issues, tests, or PRs, **always scrub real phone numbers, customer names, and real `TxId` values** (`25078XXXXXXX`, `TxId: 10000000001`).
