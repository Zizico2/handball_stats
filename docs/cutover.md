# Moving Arcazzi to Vercel and Turso

Only the repository owner should run these steps. Keep the Cloudflare Worker and its D1 database until Vercel production has been verified.

Merging to `main` no longer deploys the Worker. The running Worker is unaffected.

## 1. Create the databases

1. Create a Turso group in AWS EU West (Ireland), `aws-eu-west-1`. `vercel.json` runs functions in the matching Vercel region, `dub1`. If you choose another location, change `regions` too.
2. Create two databases in it: `arcazzi` for production and `arcazzi-rehearsal` for practising the copy.
3. Create a database token for each, and an organization API token for the preview workflow.

## 2. Create the Vercel project

1. Create a project named `arcazzi` with the Next.js preset and Node 24. Don't add the custom domain yet.
2. Set these variables in Vercel:

| Variable | Preview | Production |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Test instance | Production value |
| `CLERK_SECRET_KEY` | Test instance | Production value |
| `OPENAI_API_KEY` | Optional | Optional |
| `E2E_RESET_TOKEN` | Leave unset | **Never set** |

The workflows pass `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` with each deployment, so it always uses the database that was just migrated.

3. Under Deployment Protection, create an automation bypass secret.

## 3. Configure GitHub

Repository variables: `VERCEL_ORG_ID`, `TURSO_ORGANIZATION`, `TURSO_GROUP`, and the existing `CLERK_PREVIEW_PUBLISHABLE_KEY`. Leave `VERCEL_PROJECT_ID` until step 4, because adding it turns the deployment workflows on.

Repository secret: `VERCEL_TOKEN`. The production build uses it before approval.

| Environment | Secrets | Variables |
|---|---|---|
| `preview` | `TURSO_PLATFORM_TOKEN`, `CLERK_SECRET_KEY`, `E2E_CLERK_EMAIL`, `VERCEL_AUTOMATION_BYPASS_SECRET` | `EXPECT_PAID_VOICE` |
| `production` | `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `CLERK_SECRET_KEY`, `E2E_CLERK_EMAIL`, `VERCEL_AUTOMATION_BYPASS_SECRET` | `CLERK_PUBLISHABLE_KEY`, `PRODUCTION_URL`, `EXPECT_PAID_VOICE` |

- Add yourself as a required reviewer on `production`, and restrict it to `main`.
- Set `EXPECT_PAID_VOICE` to `true` where Vercel has an `OPENAI_API_KEY`, otherwise `false`.
- The production smoke test signs in and only reads. Give it a dedicated Clerk user.
- Replace the required checks on `main` with `Quality`, `Build`, `Browser tests`, `Production browser tests` and `Preview`.

## 4. Bootstrap the first deployment

Vercel assigns a new project's first deployment to Production, so make it deliberately. Use the rehearsal database. No custom domain points here yet.

```bash
export TURSO_DATABASE_URL=libsql://arcazzi-rehearsal-<organization>.turso.io
export TURSO_AUTH_TOKEN=<rehearsal token>
export VERCEL_CLI_VERSION=69.11.0

bun run db:migrate
bunx vercel@69.11.0 link
bunx vercel@69.11.0 pull --environment=production
bunx vercel@69.11.0 build --standalone --environment=production
bun scripts/vercel-deploy.ts production
```

Add the `VERCEL_PROJECT_ID` repository variable, then re-run the `Preview` workflow on a PR. Check that it deploys, passes its smoke test, and deletes its database when the PR closes.

## 5. Rehearse the data copy

`db:migrate` proves that Turso rejects orphan rows. The copy preserves integer IDs and autoincrement sequences, runs as one transaction and refuses a destination that has been used. It checks row counts, sequences and foreign keys.

Export D1 from a checkout of the last Cloudflare release, or from any folder with the Worker's `wrangler.toml`. The files contain personal data. Keep them private and delete them afterwards.

```bash
umask 077
bunx wrangler@4 d1 export arcazzi --remote --output dump.sql
bunx wrangler@4 d1 execute arcazzi --remote --json \
  --command "SELECT name, seq FROM sqlite_sequence" > sequences.json
```

From this checkout, with the `TURSO_*` variables still set to an unused rehearsal database:

```bash
python3 scripts/prepare-snapshot.py dump.sql sequences.json snapshot.db
bun run db:migrate
node --import tsx scripts/copy-snapshot.ts snapshot.db copy
node --import tsx scripts/copy-snapshot.ts snapshot.db verify
```

Time the rehearsal, because it sets the length of the write freeze. Sign in to the bootstrap deployment and compare a few past games and CSV exports with the live app.

## 6. Cut over

Choose a time with no matches.

1. Merge the PR stack into `migrate/astryx-vercel`, then that branch into `main`. Wait at the `production` approval.
2. Stop writes to the Worker, for example with a Cloudflare rule that blocks `POST`, `PUT` and `DELETE` on `/api/*`. Don't skip this: events recorded after the export are not copied.
3. Export D1 again and repeat the step 5 copy into the empty `arcazzi` database.
4. Approve the production deployment and wait for its smoke test.
5. Add `arcazzi.bernardobordadagua.com` to the Vercel project. Remove the Worker's custom domain and create the DNS record Vercel shows.
6. If Clerk uses a production instance, check its allowed origins and keep its own DNS records unchanged. They are separate from the app's record.
7. Set `PRODUCTION_URL` to `https://arcazzi.bernardobordadagua.com` and re-run the deploy job.
8. Play a short match from lineup to CSV export, then remove the write block.

## Rollback

**App only.** Run `bunx vercel@69.11.0 rollback`. Migrations stay applied, which is why they must work with the previous version. Vercel stops assigning new production deployments to the domain until you promote one.

**Back to Cloudflare, before anyone has written to Turso.** Point the domain back at the Worker and remove the write block. D1 is unchanged.

**Back to Cloudflare, after new writes.** D1 doesn't have them, and there is no automatic reverse copy. Prefer fixing forward on Vercel. If you must go back:

1. Block writes on Vercel.
2. Export Turso with `turso db shell arcazzi .dump > turso.sql`, and keep that file.
3. Load it into a **new** D1 database, compare row counts and `sqlite_sequence`, then bind the Worker to it.
4. Move the domain back. Keep the original D1 database untouched.

## Retire Cloudflare

After Vercel production has handled real matches and you no longer need the rollback:

1. Take a final D1 export and store it privately.
2. Delete the Worker, the D1 databases and any remaining `arcazzi-pr-*` databases.
3. Remove `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_WORKERS_SUBDOMAIN` and the `beta` environment from GitHub.
