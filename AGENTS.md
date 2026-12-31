# Working in this repository

Use Bun for packages and Node 24 to run the app. Commit `bun.lock`. Run `bun run verify` before handing work over, and the browser suites after changing UI, data loading or routes.

- `src/app` holds routes, `src/components` UI, `src/lib` isomorphic code, `src/sdk` the browser API client and `src/server` server-only code. The browser may import the Hono app only as a type.
- Server data belongs in TanStack DB. Create a new `DbClient` per server render and never put user data in `'use cache'`.
- Scope every database query by `userId`. Keep multi-statement writes in one transaction or batch.

## UI with Astryx

Every PR that changes existing UI or introduces new UI must include screenshots of the affected screens in the PR description. Capture the running app with test data, upload the screenshots as GitHub attachments, and verify the embeds. Include before and after screenshots for changes to existing UI where it makes sense, and include mobile and desktop views when the layouts differ.

Build UI from Astryx components: AppShell, TopNav and SideNav for the frame, then Layout, Section, Stack and Grid. Use component props first, then `xstyle` with tokens. Avoid `className`, inline styles and raw hex. Write custom StyleX only for a usability need or a domain visual such as the goal grid.

Check the installed API instead of relying on memory:

- `bun run astryx build "<screen idea>"` and `bun run astryx template --list` to choose a starting point
- `bun run astryx component <Name>` before using a component
- `bun run astryx docs layout` before changing a template's frame

Shared colors, type and control sizes live in `src/themes/arcazzi/arcazziTheme.ts`. After changing it, run `bun run theme:build` and commit the generated files. Touch controls must be at least 44px tall, and live-match event, player and goal buttons at least 56px. Labels must fit at 360px.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- ASTRYX:START -->
Astryx v0.7.13 · 174 components
CLI: run every command as `bunx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx template <Block>` for parts it lacks; `astryx component <Name>` to read props before using one.
Changing an existing page? Keep it: skip step 2 and add blocks/components inside its sections.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then the xstyle prop / StyleX tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides. Run `astryx theme add <slug>` to import; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any className=, style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or the xstyle prop + a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
<!-- ASTRYX:END -->
