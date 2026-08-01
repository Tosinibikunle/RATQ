# SOPs — Standard Operating Procedures

**Companion to:** [RATQ Community Platform.md](./RATQ%20Community%20Platform.md) (Strategic Overview & Business Roadmap)
**See also:** [CTO_ROADMAP.md](./CTO_ROADMAP.md) for architecture.
**Last verified against:** `beta` @ `59d7db3`

> Procedures below are the ones the repository actually supports today.
> Section 8 lists procedures the strategic overview implies but that are not
> yet defined anywhere — they are open, not undocumented.

---

## 1. Contribution workflow

[CONTRIBUTING.md](../CONTRIBUTING.md) is canonical. The short version:

1. Open or claim a GitHub Issue. No work happens without one.
2. Comment on the issue to claim it before starting.
3. Branch from **`beta`**, never `main`.
4. Name the branch `feature/…`, `feat/…`, `hotfix/…`, `community/…`, or
   `chore/…` — the org-wide branch-naming check rejects anything else.
5. Reference the issue number in the PR description.
6. One issue per PR. Split unrelated changes.

## 2. Local setup

**Frontend**

```bash
git checkout beta
npm install
cp .env.example .env.local     # defaults work against mock data
npm run dev                     # http://localhost:3000
```

**Backend**

```bash
cd payload-backend
pnpm install
cp .env.example .env            # set PAYLOAD_SECRET; DATABASE_URI default matches compose
docker compose up -d postgres   # postgres 16 on host port 5433
pnpm payload migrate
pnpm dev                        # admin UI at /admin
```

The first user you register through the admin UI is a `developer` by default.
`role` is admin-writable only, so promote the first admin directly in the
database or via a seeded migration.

## 3. Pre-PR checks

There is no CI running these. Run them yourself.

| Check | Frontend | Backend |
| --- | --- | --- |
| Lint | `npm run lint` | `pnpm lint` |
| Tests | `npm run test:run` | `pnpm test` |
| Types | `npm run build` (no standalone script) | `pnpm build` |

Pre-existing lint errors in files you did not touch are expected. Make sure you
do not add new ones.

## 4. Schema changes

Payload's Postgres adapter uses committed migrations. Never edit a migration
that has already been applied anywhere.

1. Change the collection config in `payload-backend/src/collections/`.
2. Generate a migration with the Payload CLI.
3. Commit **both** the generated `.ts` and `.json` files, and the updated
   `src/migrations/index.ts`.
4. Regenerate types: `pnpm generate:types` (updates `src/payload-types.ts`).
5. If you added or changed admin components, run `pnpm generate:importmap`.
6. Apply locally with `pnpm payload migrate` and verify before pushing.

Production applies migrations automatically — the container's start command is
`payload migrate && next start`. A broken migration is therefore a failed boot,
not a silent skip.

## 5. Deployment

**Backend (automatic).** Any push to `beta` touching `payload-backend/**` runs
`.github/workflows/deploy-backend.yml`, which SSHes to the droplet and executes
`/srv/ratq-repo/deploy-backend.sh`. The SSH key is a forced-command key — the
workflow cannot run anything else. `workflow_dispatch` allows a manual re-run.

Required repository secrets: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_SSH_KEY`.

Required droplet environment (`docker-compose.prod.yml`): `POSTGRES_PASSWORD`,
`PAYLOAD_SECRET`, `SITE_DOMAIN`.

**Frontend.** Deployed through Cloudflare Pages, configured outside this
repository. There is no frontend deploy workflow to inspect or trigger here.

**Rollback.** Not automated. The practical path is to revert the offending commit
on `beta` and let the deploy workflow redeploy — with the caveat that a migration
already applied to the production database does not roll back with it. Write
reversible `down` migrations for anything destructive.

## 6. Content and moderation operations

All handled through the Payload admin UI. Statuses are enforced by the schema:

| Task | Where | Mechanics |
| --- | --- | --- |
| Publish or retire a resource | `resources` | `status`: `draft` → `published` → `archived`. Only `published` is visible to the public frontend |
| Award or revoke an Itqan badge | `resources` | `itqan_badge` checkbox. Admin-only field access — publishers cannot self-certify |
| Handle a user report | `reports` | `status`: `open` → `resolved` or `closed` |
| Process an access request | `access-requests` | `status`: `pending` → `approved` or `denied`. Publisher rationale goes in the restricted `publisher_notes` field |
| Revoke an API key | `api-keys` | Delete the record. Keys are immutable — there is no rotation, and the plaintext value was shown to the owner exactly once at creation |
| Grant admin or publisher role | `users` | `role` field. Admin-writable only |

## 7. Repository automation

Configured in `.github/workflows/`, mostly delegating to
`Itqan-community/.github` shared workflows:

- **Branch naming** and **org compliance** — PR gates (currently scoped to
  `main`/`staging`).
- **Community contributor detection** — labels PRs from outside the core team.
- **Notion sync** — mirrors issues, comments, and merged PRs to the roadmap.
- **Slack notifications** — issue and PR activity.
- **Release Drafter** — assembles release notes from PR labels
  (`feature`/`feat`, `fix`/`bug`, `chore`), configured in
  `.github/release-drafter.yml`.
- **Stale PRs** — daily cron.
- **Post-deploy health check** — runs on `main`/`staging` pushes.

## 8. Not yet defined

Named here so nobody assumes a procedure exists. Each is a candidate issue.

- **Backup and restore.** Production data lives in the `payload_postgres_data`
  and `payload_media` Docker volumes. No backup schedule, offsite copy, or
  restore drill is committed. The strategic doc's Q2 plan calls for automated
  backup/recovery pipelines.
- **Itqan Standard review SOP.** The badge field exists and is admin-gated; the
  scholarly review process, reviewer appointment, annual re-verification cycle,
  and revocation protocol described in the strategic doc are not written down.
- **Incident response.** No on-call rotation, severity definitions, or escalation
  path. The health-check workflow does not currently run against `beta`.
- **DMCA and takedown handling.** Referenced in the strategic doc; no procedure
  or contact route exists.
- **Rate limiting and abuse response.** Not configured in Caddy or Payload.
- **Uptime and performance monitoring.** The strategic doc commits to ≥ 99.5%
  uptime and < 300ms p95 API response; nothing currently measures either.
