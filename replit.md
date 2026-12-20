# TallyBill Workspace

## Overview

TallyBill is a bill-splitting app for iOS and Android (Expo/React Native), backed by an Express API server and a small web site at tallybill.app, built in a pnpm workspace monorepo using TypeScript.

It started as a mobile remake of the TallyBill Django web app (https://github.com/mimifishman/TallyBill) and now ships on the App Store and Google Play. Release history: `CHANGELOG.md`.

## What it does

- Scan a receipt photo: AI models read the items, prices, discounts, tax and tip, in any language (Hebrew included), and translate item names, keeping the original under each translation
- Split bills with color-coded person assignment per line item
- Discounts per item or per bill, as a percentage, applied in rounds
- Tax and tip per bill as a % or an amount, with a per-person tip override
- Optional login: guests can scan and split, but have no history
- Share a bill by link (`tallybill.app/b/CODE`) or 6-char join code; friends without the app open it in a browser. Shared bills open view only, with an Edit button
- Circles: saved groups of people to add to a bill
- Design: emerald primary `#10B981`, coral accent `#FB7185`

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Mobile**: Expo SDK 54, Expo Router, TanStack Query, Inter fonts, `expo-updates` for over-the-air updates
- **Web (tallybill.app)**: Vite + React, static
- **Auth**: Clerk (social login + email/password). Server uses `@clerk/express` with `getAuth()` to validate tokens and map Clerk user IDs to local integer user IDs via a `clerkId` column on the users table. Mobile uses `@clerk/expo` (ClerkProvider + useSignIn/useSignUp/useSSO hooks). Clerk SDKs talk directly to the instance's Frontend API at `clerk.tallybill.app` (derived from the publishable key); there is no Clerk proxy.
- **Receipt reading**: Gemini, with OpenAI and Anthropic models in supporting roles (see below)

## Receipt scanning

`POST /api/ocr` takes a base64 photo and returns the bill. The pipeline is `scanReceipt` in `artifacts/api-server/src/lib/receipt-scan.ts`; the route settings and the measurements behind each default are in `artifacts/api-server/src/routes/ocr.ts`.

- **Money reader**: Gemini 3.5 Flash (`OCR_MODEL`, default `gemini-3.5-flash:none`) reads items, prices, discounts, tax, tip, currency and the printed total. The photo is turned upright and the shop header is cropped off (`OCR_HEADER_CROP`); a whole-photo reading runs at the same time and wins when it agrees with the receipt and finds more.
- **Gemini routes**: the own Google key (`GEMINI_API_KEY`) is preferred, Replit's Gemini integration is the second route (`OCR_GEMINI_SOURCE=replit` swaps them). A slow read is raced on the other route before falling back.
- **Fallback**: gpt-5.4 (`OCR_FALLBACK_MODEL`, `off` to disable) reads when Gemini fails. It was gpt-4o until Replit stopped serving it (2026-12-17).
- **Second opinion**: gpt-5.4 (`OCR_SECOND_MODEL`, `OCR_SECOND_EFFORT`) is asked only when the items do not add up to the receipt's printed total, and kept only if its answer does.
- **Item names**: read again from full-resolution strips by several readers (`OCR_NAMES`, default `gemini-3.5-flash:none,claude-sonnet-5`) and voted line by line; a spelling pass (`OCR_SPELLING`, default `claude-opus-5`) fixes Hebrew names. Names never change amounts.
- **Translation**: `POST /api/ocr/translate`, models tried in order (`OCR_TRANSLATE_MODEL`, default `gemini-3.5-flash:none,gpt-5.4:low`). gpt-4o is no longer served by Replit's OpenAI integration (400 "not supported", 2026-12-17). Failures are logged as `translate: model(s) failed`.
- **Limits**: `ocrGuard` meters both routes without requiring sign-in: guests per phone (`X-Guest-Owner-Id`), signed-in users per account, plus a daily ceiling for everyone. Limits are env-tunable (`OCR_GUEST_PER_DAY`, `OCR_DAILY_CEILING`, …; see `lib/usage-limits.ts`).
- **Time budget**: `OCR_BUDGET_MS` (default 17 s) for the server's share of a scan.
- **Eval and checks**: receipt fixtures are in `artifacts/api-server/fixtures`; `pnpm --filter @workspace/api-server run eval:ocr` scores a model or prompt change, and the `check:*` scripts cover the scan and access logic.

## Artifacts

| Artifact | Port | Description |
|---|---|---|
| `artifacts/api-server` | 8080 | Express API server |
| `artifacts/mobile` | 18115 | Expo React Native app (iOS and Android) |
| `artifacts/share-bill` | 25729 | tallybill.app: landing page, shared web bill (`/b/:code`), privacy and support pages, `.well-known` app-link files |
| `artifacts/mockup-sandbox` | 8081 | Component preview server (Canvas) |

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/mobile run update:publish -- --channel production --message "…"` — publish an over-the-air update. Never run a bare `eas update`: it would ship a bundle without the API domain and Clerk key

## Releases

- Server and web changes reach every user as soon as they are published from Replit.
- App builds are made with EAS (`eas.json`): build numbers are remote and auto-incremented; only `expo.version` lives in `artifacts/mobile/app.json`. Apple closes a version once it is live, so each store release needs a new version.
- Over-the-air updates reach installed builds of the same app version (`runtimeVersion` policy `appVersion`), on the build's channel (`production`, `preview`, `development`). Anything native (dependencies, `app.json`) needs a new version and store build.

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (provisioned by Replit) |
| `CLERK_SECRET_KEY` | Clerk secret key (server) |
| `CLERK_PUBLISHABLE_KEY` | Clerk publishable key (server, and the mobile dev script) |
| `GEMINI_API_KEY` | Own Google Gemini API key, the preferred Gemini route |
| `AI_INTEGRATIONS_GEMINI_API_KEY`, `AI_INTEGRATIONS_GEMINI_BASE_URL` | Replit's Gemini integration (second Gemini route) |
| `AI_INTEGRATIONS_OPENAI_API_KEY`, `AI_INTEGRATIONS_OPENAI_BASE_URL` | Replit's OpenAI integration (fallback, second opinion, translation, names) |
| `AI_INTEGRATIONS_ANTHROPIC_API_KEY`, `AI_INTEGRATIONS_ANTHROPIC_BASE_URL` | Replit's Anthropic integration (names reader and spelling pass) |
| `RESEND_API_KEY` | Email (password reset) |
| `PRIVATE_OBJECT_DIR`, `PUBLIC_OBJECT_SEARCH_PATHS` | Object storage for receipt images |
| `OCR_*` | Optional scan settings, listed above; defaults are in `routes/ocr.ts` |

The mobile app's `EXPO_PUBLIC_DOMAIN` and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` come from `eas.json` for store builds and from `.env.development` / the dev script for development.

## DB Schema

Tables: `users`, `bills`, `bill_members`, `bill_users`, `bill_lines`, `bill_line_members`, `circles`, `circle_members`, `usage_counters`

- `bills.join_code` — 6-char uppercase alphanumeric code for bill sharing
- `bill_users` — split participants with a color and optional `tip_override`
- `bill_line_members` — many-to-many: which persons share each line item
- `bill_members` — tracks which app accounts have access to a bill
- `bill_lines` — `total` is what the line is charged (after its discount); `original_total` is the full price when discounted
- `circles` / `circle_members` — saved groups of people
- `usage_counters` — scan and translate counts for the OCR limits

## Mobile App Routes

| Route | Screen |
|---|---|
| `/` | Home (See My Bills, Add Bill, Join Bill). Signed out: first launch → `/welcome`, otherwise → login |
| `/welcome` | First-run guide; `?replay=1` from Settings → How TallyBill works |
| `/(auth)/login` | Login, with a guest option |
| `/(auth)/register` | Registration |
| `/(auth)/name` | Ask a new social-login account for its name |
| `/(auth)/forgot-password`, `/(auth)/reset-password`, `/(auth)/change-password` | Password flows |
| `/sso-callback` | Clerk social-login callback |
| `/(tabs)/bills` | Bill history |
| `/(tabs)/join` | Join a bill by code |
| `/(tabs)/circles` | Circles (signed-in only) |
| `/(tabs)/settings` | Settings: account, Share / Rate TallyBill, Send feedback, How TallyBill works, version |
| `/circles/[id]` | One circle and its members |
| `/bill/new` | Create a new bill |
| `/bill/[id]` | Bill: people, items, discount, tax, tip; view-only until Edit for people who did not create it |
| `/bill/[id]/scan` | Scan a receipt and review the items before adding them |
| `/bill/[id]/totals` | Per-person totals with tip override |
| `/bill/[id]/share` | Share the bill's link and join code |
| `/bill/join` | Join a bill by code (redirect) |
| `/b/[code]` | Opens a shared `tallybill.app/b/CODE` link in the app |

## API Routes

All under `/api`. Bill sub-routes go through `requireBillAccess`: the signed-in account is checked first, then the bill's join code (sent by the app or web bill).

- `GET /api/healthz` — health check
- `POST /api/auth/register`, `POST /api/auth/login` — retired (410); sign-in is Clerk
- `PUT /api/auth/password`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` — password management
- `GET /api/me`, `PATCH /api/me`, `DELETE /api/me` — current account (delete removes the account)
- `POST /api/me/claim-guest-bills` — move a guest's bills to the account after sign-up
- `GET /api/me/events` — server-sent events for the account
- `GET /api/bills` — list bills (auth required)
- `GET /api/bills/guest` — a guest's bills
- `POST /api/bills` — create bill (optional auth, guest OK)
- `POST /api/bills/join` — join bill by code (auth required)
- `GET /api/bills/by-code/:joinCode` — find a bill by its code
- `GET /api/bills/:id` — bill + lines + users
- `PUT /api/bills/:id`, `PATCH /api/bills/:id` — update bill (title, date, currency, tax, tip, discount)
- `DELETE /api/bills/:id` — delete bill (owner only)
- `DELETE /api/bills/:id/leave` — leave a bill
- `GET /api/bills/:id/events` — server-sent events for live bill updates
- `GET/POST /api/bills/:id/lines`, `PUT/DELETE /api/bills/:id/lines/:lineId` — line items
- `POST /api/bills/:id/lines/bulk` — bulk create lines from a scan
- `POST /api/bills/:id/lines/:lineId/users` — toggle person assignment
- `GET/POST /api/bills/:id/users`, `PUT/DELETE /api/bills/:id/users/:userId` — bill participants (with colors)
- `GET /api/bills/:id/totals` — per-person totals (subtotal, tax share, tip)
- `POST /api/bills/:id/storage/uploads/request-url`, `GET /api/bills/:id/storage/objects/uploads/:objectId` — receipt image upload and download
- `POST /api/ocr` — scan a receipt (see Receipt scanning)
- `POST /api/ocr/translate` — translate item names
- `GET /api/currency` — detect currency from IP geolocation
- `GET/POST /api/circles`, `PATCH/DELETE /api/circles/:id` — circles
- `POST /api/circles/:id/members`, `PATCH/DELETE /api/circles/:id/members/:memberId` — circle members

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
