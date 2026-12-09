# Thirty United

The invite-only RSVP for Makes's 30th: Monday 21 December 2026, at Corner Deck, Brackenfell, kick-off 17:30. Guests open a gift box, the invitation grows out of it as a matchday programme (light or dark, from the device setting), and they reply on the ticket at the end, then confirm with a code sent by email. Vanilla JS, no framework. The earlier three.js stadium game and the React front end are in git history for [rollback](#rollback).

Backend: [Convex](convex/), called from the browser with `ConvexHttpClient` (`src/matchday/submit.js`). Hosting: Netlify.

## Run it locally

```sh
pnpm install
pnpm dev                # Vite dev server
npx convex dev          # local Convex backend
```

Run `npx convex dev` under Node 24. Node 26 can't run Convex's local backend.

## Checks

| Command | What it checks |
| --- | --- |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm typecheck` | TypeScript |
| `pnpm lint` | oxlint |
| `pnpm build && pnpm budget` | Production build, then the entry budget: at most 160 kB gzipped (160,000 bytes) |
| `pnpm test:e2e` | Playwright end-to-end tests against local Convex. Setup is in [e2e/README.md](e2e/README.md) |

## Where things live

| Path | What is there |
| --- | --- |
| `src/matchday/` | The invitation: `invite.js` (gift box, programme sections, countdown), `reply.js` (the reply ticket), `programme.css` (light and dark), plus the shared form, code card and submit path |
| `src/matchday/config.js` | `EVENT` (details and privacy notice values) and `NOTICE_VERSION` |
| `src/assets/` | The cut-out pictures, light and dark versions (hashed by Vite) |
| `public/world/fonts/` | Self-hosted Inter Tight and Cormorant Garamond (the CSP allows fonts from this site only). Credits are in `public/world/CREDITS.md` |
| `src/poster/` | Poster compositor and the Open Graph image (`pnpm og`) |
| `src/lib/` | Shared helpers: API, calendar, keepsake, seat, motion preferences, haptics |
| `convex/` | Backend functions, schema and tests, including the host-only `admin.ts` |
| `scripts/` | Entry budget check, Open Graph render, CSV export |
| `index.html` | Root page that loads the invitation |

Design decisions are in [DESIGN.md](DESIGN.md). The build brief, with the go-live checklist, is [docs/matchday-brief.md](docs/matchday-brief.md).

## Deploys and previews

Configured in `netlify.toml`.

- **Production:** the build runs `npx convex deploy --cmd 'pnpm build'`, so the Convex backend and the front end ship together.
- **Previews** (deploy previews and branch deploys): the build runs `pnpm build` only, with no `convex deploy`. They use the separate dev deployment "previews" (`modest-marten-55`), which has mock mail and its own `INVITE_KEY`. A preview never writes to production.
- `CONVEX_DEPLOY_KEY` stays Production-scoped in the Netlify UI.
- The build refuses a non-production `NODE_ENV`, so don't set `NODE_ENV` in the Netlify site's environment variables.

## Host dashboard

A read-only page for checking RSVPs on your phone, instead of `npx convex run --prod admin:summary`. It shows the headcount, each reply (name, surname, answer, plus-one, team, seat, reply time in SAST) and the name-only declines, labelled self-reported. It never shows email, WhatsApp, fun fact or how they know you.

- **Turn it on** (you run this yourself, once): `K=$(openssl rand -hex 32); printf %s "$K" | npx convex env set HOST_KEY --prod; printf %s "$K" | pbcopy; unset K`. Paste the key into your password manager, then clear the clipboard.
- **Use it:** open `https://thirty-united.netlify.app/host/` and paste the key. The key is held in memory only and is cleared when you leave the page. Refresh re-reads the data.
- **Kill switch / rotate:** `npx convex env remove HOST_KEY --prod` switches it off at once; run the turn-on command again for a new key.
- The key stays with you alone. Giving it to anyone else is a privacy-notice change.
- Previews have no `HOST_KEY`. Until `convex/host.ts` is pushed to the previews deployment the page shows "Couldn't reach the server."; once it is, the page shows "The dashboard is switched off."
- `HOST_KEY` must be at least 32 characters and different from `INVITE_KEY`, or the dashboard stays off. It is a Convex variable only: never a `VITE_*` one.
- The page is a second Vite pass (`vite build --mode host`, part of `pnpm build`), so the guest page's build output is unchanged.

## Admin commands

Host-only, run through the Convex CLI. Check which deployment your CLI points at before you run them.

| Command | Does |
| --- | --- |
| `pnpm rsvps:summary` | Counts: total, yes, maybe, no, plus-ones, expected headcount, teams |
| `pnpm rsvps:csv` | Exports all RSVPs as CSV (`admin:listRsvps` piped through `scripts/export-rsvps.mjs`) |
| `pnpm rsvps:get '{"email":"a@x.com"}'` | Shows one guest's row |
| `pnpm rsvps:delete '{"email":"a@x.com"}'` | Erases one guest on request: the guest row, their code challenges and their rate-limit buckets |
| `pnpm rsvps:reset-limits` | Resets the global code limit. Add `'{"email":"a@x.com"}'` to reset one guest's limits too |
| `pnpm rsvps:declines-csv` | Exports name-only declines as CSV. Every row is marked "self-reported, unverified" |
| `pnpm rsvps:get-decline '{"firstName":"Ada","surname":"Lovelace"}'` | Shows one decline by name |
| `pnpm rsvps:delete-decline '{"firstName":"Ada","surname":"Lovelace"}'` | Erases one decline on request: the row and that name's rate-limit bucket |
| `pnpm rsvps:delete-decline-id '{"id":"<_id>"}'` | Erases one decline by row id (same effect as `delete-decline`); use when the typed name misses |
| `pnpm rsvps:reset-decline-limits` | Resets the global decline limit |

Name-only declines (a guest who picked away and has not replied before) live in their own table, apart from guests. Anyone with the link can decline under any name, so treat them as unverified. They show in `rsvps:summary` as `declinesUnverified`, never in the headcount.

- Declines only work on a deployment where `DECLINES_OPEN` is `"true"`. The owner sets it. Without it the decline action answers `service_unavailable`.
- An erasure request must check both `rsvps:get` (by email) and `rsvps:get-decline` (by name), and delete from whichever holds a row. If `rsvps:get-decline` returns null, search the `rsvps:declines-csv` output for the name and delete by id with `rsvps:delete-decline-id`.

### Purge all guests

A manual step with no cron, for the end of the retention period (`RETENTION_DAYS` in `convex/admin.ts`).

```sh
npx convex run admin:purgeGuests '{"confirm":"PURGE-GUESTS"}'                  # dry run (default): counts only
npx convex run admin:purgeGuests '{"confirm":"PURGE-GUESTS","dryRun":false}'   # deletes
```

- `confirm` must be `"PURGE-GUESTS"`.
- `dryRun` defaults to `true`.
- Declines are purged too, in batches after the guests.
- Before the hard-coded floor (the event date plus `RETENTION_DAYS`), nothing is deleted. The result reads `before_floor`.

## Rollback

- The git tag `react-final` marks the last React front end. The three.js game is on the `feat/red-room` branch (commit `8f7994d`).
- In Netlify, use "Publish deploy" on the last React build.

Backend changes are additive, so the React build still works against the current backend.
