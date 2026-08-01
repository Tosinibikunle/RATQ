# CTO Roadmap — Technical Architecture

**Companion to:** [RATQ Community Platform.md](./RATQ%20Community%20Platform.md) (Strategic Overview & Business Roadmap)
**Scope:** what is actually committed and running today, on the `beta` branch.
**Last verified against:** `beta` @ `59d7db3`

> This is a snapshot of the built system, not a plan of record. Priorities and
> sequencing live in the [RATQ Roadmap](https://app.notion.com/p/3a97056925c8808991f9c2073cc28f25)
> and the GitHub issue queue. Where the strategic overview describes something
> that does not exist yet, this document says so rather than filling the gap
> with intent.

---

## 1. Branch reality

| Branch | What it is | Where it's served |
| --- | --- | --- |
| `main` | The original RATQ knowledge base — Markdown content, an Obsidian vault, and a static site. No application code. | [ratq.itqan.dev](https://ratq.itqan.dev/) |
| `beta` | The Next.js/TypeScript platform rebuild. All active development. | [beta.ratq.itqan.dev](https://beta.ratq.itqan.dev) |

All contributions target `beta`. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## 2. Stack, as committed

The repo holds two applications:

**Frontend** (repo root, package `ratq-frontend`)
- Next.js 16 App Router, React 19, TypeScript (`strict: true`)
- Tailwind CSS 3 + `@tailwindcss/forms`, GSAP for motion
- SWR for client-side data fetching
- Vitest + Testing Library + jsdom; specs in `src/__tests__/`

**Backend** (`payload-backend/`, package `payload-backend`)
- Payload CMS 3 on its own Next.js 16 instance
- PostgreSQL via `@payloadcms/db-postgres`; Lexical rich text; `sharp` for media
- pnpm (the frontend uses npm — this is intentional, they build separately)
- Vitest; collection specs colocated as `src/collections/*.test.ts`

### On Django

The strategic overview's Q1 plan names Django for the admin panel and API. **That
was superseded by Payload.** No Django code exists in the repository. Two residues
remain in the frontend and are worth knowing about before you read `api-client.ts`:

- `NEXT_PUBLIC_API_URL` defaults to `http://localhost:8000` and is still described
  in comments as the Django backend.
- `NEXT_PUBLIC_DATA_MODE` (`mock` by default) gates requests, reports, and API-key
  endpoints against that not-yet-built API. Auth and the resource catalog bypass
  it and always hit real sources.

## 3. Data flow

Resources do not come from one backend. `src/lib/sources/` is a small adapter
layer, and this is the piece of the architecture most worth understanding:

```
ratq-native.ts ─┐
cms.ts ─────────┼─→ registry.ts ─→ aggregate.ts ─→ /api/resources ─→ SWR hooks ─→ UI
payload.ts ─────┘
```

- Each source implements `ResourceSource` (`list`, optional `getDetail`) and
  normalizes into the shared `Resource` type in `src/types/resource.ts`.
- `aggregate.ts` fans out with `Promise.allSettled` — a failing source is logged,
  not fatal — then sorts and paginates over the merged list in memory. Fine at
  today's scale (~93 resources); revisit if a single source grows large.
- Adding a data provider means adding one file and registering it in
  `registry.ts`. Nothing downstream changes.
- The public Payload source filters `where[status][equals]=published`, so drafts
  and archived docs stay admin-only.

### Caching

Route handlers and the resource detail page run on the **edge** runtime.
`src/lib/edge-cache.ts` wraps responses in the Workers Cache API because
Cloudflare Pages Functions do not honor zone Cache Rules or Next's fetch cache
for routes that read `searchParams` — the comment in that file documents the
live confirmation. Responses also set `s-maxage=300, stale-while-revalidate=60`.

## 4. Backend model

Seven collections, all in `payload-backend/src/collections/`:

| Collection | Purpose | Notable access rules |
| --- | --- | --- |
| `users` | Accounts and auth | Public self-registration; read requires auth; update/delete self only. `role` (`developer`/`publisher`/`admin`) is **admin-writable only** — it is a privilege-escalation vector, not self-declared metadata |
| `resources` | The catalog | Slug uniqueness enforced by hook; `itqan_badge` admin-writable only; `status` is `draft`/`published`/`archived` |
| `comments` | Resource discussion | `author_name` is denormalized and write-restricted |
| `reports` | User-flagged content | `status` is `open`/`resolved`/`closed` |
| `access-requests` | Developer → publisher approval flow | `status` is `pending`/`approved`/`denied`; `publisher_notes` restricted |
| `api-keys` | Developer credentials | Owner-scoped read/delete; **update disabled** |
| `media` | Uploads | — |

**API keys** back the strategic doc's "hashed, never stored in plain text" claim
concretely: `crypto.randomBytes(24)` behind a `ratq_live_` prefix, SHA-256 hashed
on `beforeChange`, plaintext passed through `req.context` so `afterChange` can
return it exactly once. Scopes are `read` and `read,write`. There is no rotation
endpoint — revocation is deletion.

**Migrations** are committed (9 to date, `src/migrations/`) and registered in
`index.ts`. They run automatically on container start.

## 5. Auth

Payload's built-in auth on the `users` collection. The frontend's `useAuth` hook
stores the access/refresh tokens and a `ratq_user` JSON blob in `localStorage`,
and always talks to the Payload API regardless of `DATA_MODE`.

The strategic overview raises unified SSO across the Itqan ecosystem as an open
architectural decision. **It is still open.** Nothing in this repo implements or
depends on a central identity provider; `users` is RATQ-local.

## 6. Internationalization

Arabic-first, as the strategic doc requires. `src/i18n/LanguageContext.tsx`
defaults to `ar`, derives direction (`rtl`/`ltr`) from locale, and persists the
choice to `localStorage`. Strings live in `src/i18n/messages/{ar,en}.json`.
UI text goes through the `t.*` object — hardcoded strings are a review comment.

## 7. Deployment

**Backend** — DigitalOcean droplet, Docker Compose.
- `.github/workflows/deploy-backend.yml` fires on push to `beta` touching
  `payload-backend/**` (plus manual `workflow_dispatch`).
- It SSHes with a **forced-command** key: the server ignores the submitted
  command and always runs `/srv/ratq-repo/deploy-backend.sh`. The script lives on
  the droplet, not in this repo.
- `docker-compose.prod.yml` runs postgres 16-alpine (with a `pg_isready`
  healthcheck gate), the app image, and Caddy. Caddy terminates TLS for
  `$SITE_DOMAIN`, reverse-proxies to `app:3000`, and sets `nosniff`,
  `X-Frame-Options: DENY`, and XSS headers.
- The container's start command is `payload migrate && next start`.
- Named volumes: `payload_postgres_data`, `payload_media`, `caddy_data`,
  `caddy_config`.

**Frontend** — Cloudflare Pages via `@cloudflare/next-on-pages`, per the code
comments in `src/app/resources/[slug]/page.tsx` and `src/lib/edge-cache.ts`.
No frontend deploy workflow is committed to this repo; that pipeline is
configured outside it.

## 8. Known gaps

Verified as of the commit above. Listed because a contributor will trip over
them, not as a promise that they'll be fixed.

- **No CI runs lint, tests, or typecheck.** The committed workflows cover branch
  naming, org compliance, community detection, Notion sync, Slack notifications,
  release drafting, stale PRs, and a post-deploy health check. Verification is
  local and on the honor system — run `npm run lint` and `npm run test:run`
  yourself.
- Most of those workflows trigger on `main`/`staging`. Active development is on
  `beta`, so they largely do not fire on the work being done.
- The frontend has no `typecheck`/`tsc` script despite `strict: true`. `next build`
  is the de facto typecheck.
- Pre-existing lint errors are known and tracked as good-first-issues rather than
  fixed in bulk (see CONTRIBUTING.md).
- `.env.example` points `NEXT_PUBLIC_PAYLOAD_API_URL` at
  `staging.api.ratq.itqan.dev/api`; the in-code fallback is
  `api.beta.ratq.itqan.dev/api`. Confirm which host you want before relying on
  the default.
- Nothing in the committed configuration implements rate limiting, despite the
  strategic doc listing it under Security & Privacy.
- `payload-backend/README.md` is still the unmodified `create-next-app` template.
- No automated backup or restore is committed — only Docker named volumes.

## 9. Open decisions carried from the strategic overview

These are business or architecture calls, not code gaps. They are listed here so
the technical doc and the strategic doc do not drift apart.

1. **Unified authentication / SSO** — deferred, no migration plan documented.
2. **Flarum integration** for community data — unexplored in code.
3. **KPI targets** — still `???` in the strategic overview.
4. **Resource-type prioritization** — the strategic doc lists this as a blocker;
   the shipped `resources.type` enum is the current de facto answer.
