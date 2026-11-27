# LendLoop

Borrow what you need. Lend what you don't.

A neighborhood tool-lending board: neighbors list tools they are willing to
lend, request to borrow from each other, and get automated notifications and
overdue reminders handled by n8n.

## Stack

- **Next.js (App Router) + TypeScript** — UI
- **Clerk** — authentication
- **Convex** — data, authorization, and backend logic
- **n8n** (self-hosted via Docker or n8n Cloud) — workflow automation

## Features

- Public landing page with a read-only list of available tools (name and
  category only — no owner details for anonymous visitors).
- Signed-in users can list tools (name, category, condition, short
  description), request to borrow for a date range, approve/decline requests
  on their own tools, and mark loans as returned.
- Views: browse all tools with availability status and a category filter,
  "My listings", "My requests", "Incoming requests".
- Roles: **user** (manages only their own listings and requests) and
  **admin** (can remove any listing, view all loans, and mark a lender as a
  Trusted Lender). All rules are enforced in Convex functions, not just the UI.
- n8n automations: request notifications (webhook) and daily overdue
  reminders (scheduled), with HMAC-signed requests in both directions,
  idempotent write-backs, retries, and a central error workflow.
- Bonus: recent automation activity is shown on each request/loan in the UI.

## Local setup

### 1. Clerk

1. Create a Clerk application at https://dashboard.clerk.com.
2. Copy `.env.local.example` to `.env.local` and fill in
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`.
3. In Clerk, create a **JWT template named `convex`** (default claims are
   fine; add `email` and `name` claims). Copy its **Issuer** URL.

### 2. Convex

```sh
npm install
npx convex dev          # creates/links a project, generates convex/_generated
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<issuer-from-clerk>
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set N8N_SIGNING_SECRET <random-hex-1>
npx convex env set N8N_INBOUND_SECRET <random-hex-2>
npx convex env set N8N_WEBHOOK_URL https://<your-n8n>/webhook/lendloop-request-notification
```

`NEXT_PUBLIC_CONVEX_URL` goes in `.env.local`. The `*_SECRET` values are two
independent random strings (e.g. `openssl rand -hex 32`); they live only as
environment variables, never in code or in the exported workflow JSON.

### 3. n8n

```sh
cp .env.local.example .env   # or export the variables another way
N8N_SIGNING_SECRET=... N8N_INBOUND_SECRET=... \
CONVEX_SITE_URL=https://<your-project>.convex.site \
docker compose up -d
```

Open http://localhost:5678, import the three workflows from
`n8n/workflows/`, activate them, then open the settings of *Request
notification* and *Overdue reminders* and set *Error Workflow* to
*LendLoop - Error handler*. The webhook's production URL is what
`N8N_WEBHOOK_URL` must point at.

For local development, Convex (cloud) must be able to reach n8n — use a
tunnel (e.g. `n8n start --tunnel`, or n8n Cloud) or run everything locally
with `npx convex dev --local`.

### 4. Run the app

```sh
npm run dev    # http://localhost:3000
npm test       # unit tests: validation, authorization, HMAC, n8n workflow logic
```

The first sign-in whose email is in `ADMIN_EMAILS` becomes an admin.
Everyone else is a regular user.

## Architecture

```
Next.js (Clerk-protected UI)
   │  useQuery / useMutation (Convex React client, Clerk JWT)
   ▼
Convex ── internal action, HMAC-signed POST ──► n8n webhook
   │                                            (request notification)
   ◄── HMAC-signed GET/POST ── n8n schedule (daily overdue reminders)
```

- `convex/schema.ts` — users, tools, borrowRequests, reminders,
  automationEvents.
- `convex/lib/auth.ts` — every privileged function resolves the caller from
  the Clerk JWT and checks role/ownership server-side.
- `convex/lib/hmac.ts` — HMAC-SHA256 sign/verify helpers.
- `convex/automation.ts` — internal action that posts request events to n8n.
- `convex/http.ts` — HTTP endpoints n8n calls (`GET /n8n/overdue-loans`,
  `POST /n8n/reminder`), signature-verified.
- `n8n/workflows/` — exported workflow JSON (no secrets inside).

## Security decisions

- **Authorization in Convex, not the UI.** `requireUser`, `requireAdmin`,
  and `assertOwns` gate every mutation/query that touches user data. The UI
  hides buttons it shouldn't show, but the backend independently rejects
  every unauthorized call.
- **Signed integration traffic, both directions.** Convex signs webhook
  payloads to n8n with `N8N_SIGNING_SECRET`; n8n signs calls into Convex
  with `N8N_INBOUND_SECRET` (two independent secrets, so a leak on one side
  does not compromise the other). Signatures are verified with
  constant-time comparison (`crypto.subtle.verify` / `timingSafeEqual`).
  GET requests sign the exact `METHOD path?query` string; POSTs sign the
  raw body, so parameters cannot be tampered with.
- **Secrets only in environment.** Secrets live in Convex env vars and the
  n8n environment (docker-compose passes them through); the exported
  workflow JSON references `$env.*` and contains no secrets.
- **Idempotent write-backs.** Each reminder write-back carries a
  deterministic idempotency key (`requestId:date`). `recordReminder` checks
  the key first, so n8n retries can never create duplicate reminders or
  double-notify.
- **Data minimization.** The public tool list returns only name + category.
  The notification payload to n8n contains only the fields the message
  needs. Borrower/lender emails never leave the system except inside the
  signed automation payloads.
- **Input validation.** Date formats (with rollover rejection), ranges,
  name/description lengths, and booking clashes (no overlapping approved
  loans) are validated in Convex mutations, server-side, and unit-tested in
  `tests/`.
- **Security headers.** `next.config.ts` sets X-Content-Type-Options,
  X-Frame-Options, Referrer-Policy and a restrictive Permissions-Policy.
  React escapes all rendered user input (no `dangerouslySetInnerHTML`
  anywhere).
- **Soft deletes.** Removing a listing sets `removedAt`; loan history stays
  auditable and an admin removal records who did it.

## Reliability

- Convex → n8n: the notification action retries 3 times with backoff, then
  records a `notification_failed` automation event instead of failing
  silently.
- n8n → Convex: both HTTP nodes have `retryOnFail` (3 tries, 2s apart).
- A dedicated **Error handler** workflow (Error Trigger) logs any failed
  execution; set it as the error workflow on the other two after import.

## What I would change for production

- **Real notification channels**: replace the mock log nodes with email
  (SES/Postmark) and/or Slack, using n8n credentials; keep the same payload
  contract.
- **Rate limiting & abuse controls** on the Convex HTTP endpoints (e.g. per-
  IP throttling in front, or Cloudflare), plus request size limits.
- **Replay protection**: include a timestamp in the signed payload and
  reject signatures older than a few minutes.
- **Structured audit log**: a separate append-only store for admin actions
  and automation events, with retention policy.
- **Observability**: Sentry on the Next.js app, Convex log streams, and n8n
  metrics/alerts (failed-execution notifications to the team channel).
- **Testing**: the repo ships unit tests for validation, authorization,
  HMAC and the n8n node logic (`npm test`); for production add Convex
  function tests with a test deployment, Playwright e2e for the borrow
  flow, and a CI pipeline.
- **Soft-delete retention & GDPR**: scheduled purge of old personal data,
  and a data-export/delete path for users.
- **Availability rules**: prevent overlapping *pending* requests from
  blocking others (currently first-approved wins via clash check at approve
  time); add automated reminders before the due date, not only after.
