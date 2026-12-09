# E2E tests (Playwright)

End-to-end tests for the RSVP invitation. They drive the real page against the **local** Convex deployment with mock mail.

## Run

1. Start the local backend (needs Node 22 or 24 on PATH for the "use node" actions) and leave it running:
   `npx convex dev` — its banner must say `[Local] Port 3210 ... http://127.0.0.1:3210`. If it names a cloud deployment, stop.
2. The local deployment needs `MAIL_PROVIDER=mock`, `MAIL_ALLOW_MOCK=true`, `OTP_PEPPER` and `INVITE_KEY`
   (check names with `npx convex env list --names-only`).
   Set the invite key to the test default: `npx convex env set INVITE_KEY e2e-local-invite-key`
   (or export `E2E_INVITE_KEY` to whatever the local deployment uses). Never use a production key.
3. Name-only declines need `DECLINES_OPEN=true` on the **local** deployment: `npx convex env set DECLINES_OPEN true` (run it against the local deployment only; with it unset, `declines:submitDecline` answers `service_unavailable`).
4. `pnpm test:e2e` (starts `pnpm dev --port 5173` itself, or reuses a running one).

The codes come from `[mail:mock] code for <email>: <code>` lines in `npx convex logs` (`mail-code.ts`).

## Specs

| File | Covers |
| --- | --- |
| `rsvp-invite.spec.ts` | the gift box comes first and hides the programme; pulling the ribbon (tap or drag) opens onto the cover, focus on the h1; facts from `config.js`; a short drag springs back; reduced motion opens at once; no three.js, game or canvas request; a dark device setting gets the night-edition pictures |
| `rsvp-yes-maybe.spec.ts` | new YES (SIGNED, seat, poster dialog image, .ics `DTSTART;VALUE=DATE:20261221` + `SUMMARY:Makes turns 30`); same email as MAYBE (Welcome back, same seat) |
| `rsvp-decline.spec.ts` | "Can't make it" asks "Did you say Yes or Not sure here before?". **No, first time**: name-only notice wording, no email field, "Noted, <first>" / "You'll be missed..." with no seat, poster or calendar, and the row exists (`admin:getDecline`). **Yes, use my email**: email + code, "Noted, <first>". A reason with a link: inline message, zero `declines:submitDecline` calls. Failure copy (`rate_limited`, `service_unavailable`, "Try again") and the kill switch, with the action response mocked because the real limits can't be triggered safely |
| `rsvp-invite-key.spec.ts` | missing `?k=` (closed ticket); wrong `?k=` (closed after the code request) |
| `rsvp-code-card.spec.ts` | wrong code then right code; resend cooldown (client countdown and server "A code went out a moment ago") |
| `rsvp-validation.spec.ts` | YES without team / surname: inline message, zero Convex calls |

## Notes

- Every guest lands on the gift box first. `openInvite()` stops there (`window.__start`); `openReply()` also pulls the ribbon, waits for the box to go and scrolls the reply ticket (`#card`) into view.

- Decline tests use a letters-only unique surname each (`uniqueSurname` in `helpers.ts`) and, in `afterEach`, call `admin:deleteDecline` (row plus that name's limiter bucket) and `admin:resetDeclineLimits` (global bucket), via the helpers in `mail-code.ts`. The backend allows 2 declines per name per 24h (further ones silently write nothing), 50 per day and 200 rows, so skipping the cleanup makes later runs fail.
- The fast lane has two radiogroups with a "Yes" option ("Can you make it?" is "Yes"; "Did you say Yes or Not sure here before?" is "Yes, use my email"): scope clicks by the radiogroup's accessible name (`fillFastLane` does).
- Fields hidden by the form stay in the DOM: assert `toBeHidden()`, not `toHaveCount(0)`.
- Mobile viewport 390x844 with touch. Every test uses its own `e2e+<timestamp>-<pid>-<n>-<tag>@example.com`; tests that request codes reset that email's limits in `afterEach`/`afterAll`.
- Code expiry (10 minute TTL) is not tested here: it is covered by the Convex unit tests (`convex/rsvp.test.ts`, `convex/rsvpFlow.test.ts`) and would need a 10 minute wait.
