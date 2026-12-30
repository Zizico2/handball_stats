# Arcazzi

Arcazzi tracks handball matches. It covers rosters, a server-synchronized match clock, live event capture by hand or voice, and match history with CSV export.

## Tech stack

| Layer | Technology |
|---|---|
| Application | [Next.js 16](https://nextjs.org/) App Router with Cache Components, React 19, TypeScript |
| UI | [Astryx](https://astryx.atmeta.com/) and [StyleX](https://stylexjs.com/) |
| API | [Hono](https://hono.dev/) routes mounted under `/api` |
| Client data | [TanStack DB](https://tanstack.com/db) query collections, preloaded on the server |
| Client state | [XState](https://stately.ai/docs) for event entry and match sync status |
| Database | [Turso](https://turso.tech/) (libSQL) with [Drizzle ORM](https://orm.drizzle.team/) |
| Authentication | [Clerk](https://clerk.com/) |
| Hosting | [Vercel](https://vercel.com/), Node.js runtime |
| Tooling | Bun, Biome, Vitest and Playwright |

## Local setup

You need [Bun](https://bun.sh/docs/installation) 1.4.4, Node 24 and a Clerk test instance.

```bash
bun install --frozen-lockfile
cp .env.example .env
```

Replace the Clerk placeholders in `.env` with test-instance values. `TURSO_DATABASE_URL=file:local.db` keeps local data in a SQLite file and needs no token. Then create the database and start the app:

```bash
bun run db:migrate
bun run dev
```

The app runs at `http://localhost:3000`.

## Database workflow

The schema lives in `src/db/schema.ts`. After changing it, generate and apply a migration:

```bash
bun run db:generate
bun run db:migrate
```

Commit the generated files under `drizzle/`. `db:migrate` applies them to whatever `TURSO_DATABASE_URL` points at, then checks that foreign keys are enforced.

Production applies migrations while the previous version is still serving requests, so each one must work with both versions. Add columns and tables first, and remove old ones in a later release.

## Verification

| Command | Coverage |
|---|---|
| `bun run verify` | Lint, types, unit and database tests, theme output, build, client bundle check and Astryx doctor |
| `bun run test` | Vitest unit tests, plus database tests on temporary libSQL files |
| `bun run test:e2e` | Playwright on desktop Chrome and Pixel 7, a fake microphone, and screenshots of every screen |
| `bun run test:e2e:production` | Prerendered shells, prefetching and history against a production build |
| `bun run test:e2e:deployed` | Read-only smoke test against `DEPLOYED_TEST_URL` |
| `bun run check:client` | Fails if server code or secret names reach the browser bundle. Run it after `build` |

Browser tests need the Clerk values and an existing test user in `E2E_CLERK_EMAIL`. Install Chromium once with `bunx playwright install chromium`. The local suites start their own servers on ports 3471 and 3472, each with a new temporary database. Screenshots are written to `test-results/screens`.

After changing `src/themes/arcazzi/arcazziTheme.ts`, run `bun run theme:build` and commit the generated files.

## Match clock

The clock is stored on the game row: the phase, the play time already accumulated, when the current run began (empty while stopped), and a version. Only the server changes it, through `POST /api/collections/match-clock/:gameId`.

- Each command is one conditional update. A repeated or outdated command changes nothing and returns the current clock.
- Clients poll the active match every two seconds while the page is visible, so other tabs and devices follow along. They ignore responses with an older version.
- Clients count from the server's time, measured on every response, so a wrong device clock doesn't matter.

## Voice input

Open Voice settings during a match to choose speech recognition and event matching independently. Hold to record, or tap to start and stop. Cancel before finishing to discard the clip. Every event is reviewed before it is saved.

- The five-second audio window starts when the microphone is ready. Permission requests time out after 30 seconds.
- Events keep the time of the first press through review and retries. The server rejects a different half, invalid elapsed seconds and times more than 30 seconds ahead of the match clock. It clamps a smaller lead.
- If Luna fails, Rules matches the same transcript.

| Stage | Option | Data sent |
|---|---|---|
| Speech | Browser | The browser may send audio to its own speech service. |
| Speech | OpenAI | Audio and roster keywords go to OpenAI. |
| Matching | Rules | The transcript is processed locally. |
| Matching | Luna (default when available) | OpenAI receives the transcript, roster, lineup and active suspension participants. Response storage is disabled. |

A nonblank `OPENAI_API_KEY` enables the OpenAI options. Remove it and redeploy to disable them. Each user can make 60 paid requests per minute and 1,500 per UTC day, counted in the database. Using both paid stages consumes two requests. Audio uploads are limited to 250 KB.

These optional commands make paid requests with the local key:

| Command | Coverage |
|---|---|
| `bun scripts/compare-voice.ts --runs 3` | Compares Rules and Luna by accuracy, language and latency |
| `bun scripts/test-voice-audio.ts` | Checks language detection and both matchers on [recorded clips](tests/fixtures/README.md) |
| `bun scripts/test-voice-audio.ts --challenge` | Measures nine difficult clips. Recognition errors can make it fail |

## CI and deployment

| Workflow | Runs |
|---|---|
| `CI` | On every PR: `Quality`, `Build`, `Browser tests` and `Production browser tests` |
| `Preview` | On same-repository PRs: creates or reuses the PR's database, migrates it, deploys the prebuilt app and smoke-tests it. Closing the PR deletes the database |
| `Production` | On `main`: runs CI, builds once, waits for approval, then migrates, deploys that build and smoke-tests it |

Browser tests and previews need secrets, so they don't run for forks. Preview and the production release are skipped until the `VERCEL_PROJECT_ID` repository variable exists. Automatic Vercel Git deployments are off, because each deployment must be paired with a migrated database.

See [the cutover guide](docs/cutover.md) for one-time setup, the data copy, the domain move and rollback.

## Troubleshooting

- **Missing table or column:** run `bun run db:migrate`. To start over, stop the app, delete `local.db` and migrate again.
- **Clerk sign-in fails:** both publishable-key variables must hold the same key, and `CLERK_SECRET_KEY` must belong to that instance. Restart the dev server after changing `.env`.
- **Playwright cannot sign in:** check that `E2E_CLERK_EMAIL` exists in that Clerk instance, then delete `playwright/.auth/`.

## Project structure

```text
src/
  app/            Routes, layouts and the API entry point
  components/     UI
  db/             Drizzle schema and helpers
  lib/            Code shared by the server and browser
  sdk/            Browser client for the Hono API
  server/         Hono routes and server-only logic
  themes/arcazzi/ Astryx theme and its generated output
  collections.ts  TanStack DB collections
  datamodel.ts    Zod schemas and domain types
drizzle/          Generated migrations
scripts/          Migration, deployment and voice tools
tests/            unit, db, e2e, production, deployed and fixtures
```
