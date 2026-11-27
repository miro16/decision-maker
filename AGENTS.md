# Repository Guidelines

Decision Maker: a multi-user web app where a user builds a decision from options and weighted criteria, scores the options, and sees a ranking computed from score × weight. Stack: Astro 7 SSR with React 19 islands, Tailwind 4, and Supabase auth on Cloudflare Workers. Scope and rules: @context/foundation/prd.md.

## Hard rules

- Decisions are private to their owner in v1. Every new table in `supabase/migrations/` enables RLS with per-operation policies scoped to `auth.uid()`.
- Name migrations `YYYYMMDDHHmmss_short_description.sql`.
- Supabase secrets are read only through `astro:env/server` (schema in @astro.config.mjs). Never commit `.env` or `.dev.vars`, and never add a `PUBLIC_` variant.
- `createClient()` in @src/lib/supabase.ts returns `null` when env is missing. Handle that branch the way @src/pages/api/auth/signin.ts does.
- Do not edit the block between `<!-- BEGIN @przeprogramowani/10x-cli -->` markers in `CLAUDE.md`, since the 10x CLI regenerates it. Never write under `context/archive/`.

## Testing

Unit tests use Vitest (`npm test`, plain `vitest.config.ts`, node environment). A test sits beside the unit as `<name>.test.ts` under `src/`; reference: `src/lib/weighted-sum.test.ts`. Take every expected value from the PRD or a hand calculation, never from the code under test, and never assert the order inside a tie.

Ownership, validation and auth-flow checks live in `scripts/smoke.mjs` (`npm run smoke`) against a live server and local Supabase — two cookie jars, real RLS, no mocked DB. Failures are `302` redirects with `?error=`, not JSON 4xx. CI runs unit tests on the `ci` job and smoke on the `smoke` job. Before finishing a change, run `npm test`, `npm run lint`, `npx astro check`, and `npm run build` (and `npm run smoke` when the API or auth path changed). Test strategy and cookbook: @context/foundation/test-plan.md.

## Project Structure

- `src/pages/`: Astro pages. API endpoints go in `src/pages/api/`.
- `src/components/`: write a `.tsx` component only if it uses state, effects, or event handlers; otherwise use `.astro`. Group React components by feature (see `src/components/auth/`). shadcn/ui primitives live in `src/components/ui/`.
- `src/lib/`: services and helpers. Shared types go in `src/types.ts`.
- `src/middleware.ts`: add new auth-only paths to `PROTECTED_ROUTES`.

## Commands

- Scripts: @package.json. `npm run dev` runs on the workerd runtime.
- `npx astro check`: type check, which CI runs.
- `npm run build`: SSR build. Needs `SUPABASE_URL`/`SUPABASE_KEY`.
- `npm run smoke`: auth-flow check against a running server (`BASE_URL`, default `http://localhost:4321`).
- `npx supabase start`: local Supabase (needs Docker).

## UI

- Tokens live in `src/styles/global.css`: role values in `:root` and `.dark`, published through `@theme inline`. Do not write raw colours into `@theme inline`.
- Shared components live in `src/components/ui`. Check that directory before creating a component. Add a missing one with `npx shadcn add <name>`.
- No literal colours or arbitrary px/rem values in the dashboard view. Use role tokens (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`, `text-destructive`) and the components above. The view files are `src/pages/dashboard.astro`, `src/components/dashboard/DecisionDashboard.astro`, `src/components/dashboard/DecisionTable.astro`, and `src/pages/dev/dashboard-states.astro`.
- Dark is the default theme: `class="dark"` on `<html>` in `src/layouts/Layout.astro`, with no toggle. The palette (cyan primary, violet secondary and accent) lives in the `.dark` block of `src/styles/global.css`, and the glow in the `--glow` role there. Measured contrast is in `context/changes/futuristic-dashboard-ui/tokens.md`.
- Use the `shadow-glow` utility (from `--shadow-glow` in `@theme inline`) for the glow. Do not write a box-shadow with a colour.
- `badge` and `alert` exist in `src/components/ui`. Use `Badge` for markers and `Alert` (destructive) for error messages. Anchors styled as buttons use `buttonVariants` from `src/components/ui/button.tsx`, not hand-written classes.
- The decision table (options as rows, criteria as columns, score in the last column) lives in `src/components/dashboard/DecisionTable.astro`. It uses plain `<table>` elements, because Astro wraps the children of non-hydrated React components in `<astro-slot>`, which breaks a table built from `.tsx` parts. A form cannot wrap a table row, so the cell inputs attach to the row form with the `form` attribute.
- The tie-breaker wheel lives in `src/components/tie-breaker/TieBreakerWheel.tsx`, with its hook in `src/components/hooks/useWheelSpin.ts`. Whether it shows is decided on the server by `tieBreakCandidates` in `src/lib/weighted-sum.ts`: the whole first-place group, two or more options, all fully scored. The draw is client-only, uses `crypto.getRandomValues` (no `Math.random`), and is not stored, so it is gone on reload. The wheel never changes ranking data. Contrast is recorded in `context/changes/tie-breaker-wheel/tokens.md`.
- Decisions are square tiles (`aspect-square` grid) in `src/components/dashboard/DecisionTiles.astro`, with a dashed `New decision` tile while under the 20-decision cap.
- Popups use `src/components/ui/Modal.astro`: a native `<dialog>` opened by any element with `data-dialog-open="<dialog id>"`, closed by the X button, Escape or a backdrop click. Do not add a React/radix dialog: the forms must stay in the server HTML (smoke reads ids from it) and stay plain POST forms. A control with `data-autofocus` takes the first focus (the lint rule forbids `autofocus`). `keepOpen` reopens the dialog after a save unless the URL has `?error=`. The delete confirmation stays server-rendered from `confirm=delete` and opens on load (`autoOpen`).
- The decision dialogs (new, edit, delete confirmation, manage options, manage criteria) live in `src/components/dashboard/DecisionDialogs.astro`; keep them after the table and the tie-breaker in the HTML, because `scripts/smoke.mjs` ends the table and tie-breaker sections at the first `<dialog` and reads option and criterion ids after the `Manage options` title. Contrast is recorded in `context/changes/decision-tiles-and-dialogs/tokens.md`.
- The state sink for that view is `/dev/dashboard-states`; `previewDialogs` on `DecisionDashboard` renders the dialogs open and inline there.
- `scripts/scan-dashboard-literals.mjs` fails when those view files, the two wheel files above, and `Modal.astro`, `DecisionTiles.astro` and `DecisionDialogs.astro` contain a literal. The pre-commit hook runs it. Write `focus-visible:ring-3`, not `ring-[3px]`.

## Coding Style

- Merge Tailwind classes with `cn()` from @src/lib/utils.ts, not string concatenation.
- Do not use React directives such as `"use client"`. Put hooks in `src/components/hooks/`.
- Validate API input with zod. It is not installed yet, so add `zod` on first use.

## Commits & CI

@.github/workflows/ci.yml triggers on push and PR to `main`. The `ci` job runs lint, `astro check`, `npm test`, and build; the `smoke` job boots local Supabase and runs `npm run smoke`; deploy needs both.

## Environment

npm blocks the `esbuild`/`workerd` postinstall scripts. If dev or build fails, run `npm install-scripts approve esbuild workerd`.
