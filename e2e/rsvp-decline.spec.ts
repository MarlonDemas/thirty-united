import { test, expect, type Page } from "@playwright/test";
import { deleteDecline, fetchCode, getDecline, resetDeclineLimits, resetLimits } from "./mail-code";
import { MOBILE, openReply, fillFastLane, submitFastLane, enterCode, waitForCodeSent, uniqueEmail, uniqueSurname } from "./helpers";

test.use(MOBILE);
test.describe.configure({ timeout: 90_000 });

// Every test gets its own letters-only surname. afterEach erases the row and that name's per-name bucket, and resets the
// global daily bucket, so repeated runs never hit 2/name/24h, 50/day or the 200-row cap.
const created: { firstName: string; surname: string }[] = [];
const emails: string[] = [];
function guest(firstName: string) {
  const g = { firstName, surname: uniqueSurname() };
  created.push(g);
  return g;
}
test.afterEach(async () => {
  for (const g of created.splice(0)) await deleteDecline(g);
  for (const e of emails.splice(0)) await resetLimits(e);
  await resetDeclineLimits();
});

const SUBMIT = "declines:submitDecline";
const NAME_ONLY_NOTICE = "uses your first name, surname and, if you give one, a short reason only to manage RSVPs for this event.";

/** Counts POST /api/action calls that name `declines:submitDecline`. */
function countDeclineCalls(page: Page) {
  let n = 0;
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/action/.test(r.url()) && (r.postData() ?? "").includes(SUBMIT)) n += 1;
  });
  return () => n;
}

/** Asserts the name-only confirmation: no seat, poster or calendar. */
async function expectDeclineConfirmation(page: Page, first: string) {
  const card = page.locator("#card");
  await expect(card.getByRole("heading", { name: `Noted, ${first}` })).toBeVisible();
  await expect(card.locator("p.kicker")).toHaveText(/^reply saved$/i);
  await expect(card.getByText("You'll be missed. If plans change, open your invite link again.")).toBeVisible();
  await expectNoKeepsake(page);
  await expect(page.getByText("See you on matchday")).toBeHidden(); // a decline doesn't get the closing line
}
async function expectNoKeepsake(page: Page) {
  const card = page.locator("#card");
  await expect(card.locator("p.seat")).toHaveCount(0);
  await expect(card.getByText(/Seat \d{3}/)).toHaveCount(0);
  await expect(card.getByRole("button", { name: "View your poster" })).toHaveCount(0);
  await expect(card.getByRole("link", { name: "Add to calendar" })).toHaveCount(0);
  await expect(card.getByRole("link", { name: "Google Calendar" })).toHaveCount(0);
}

test("fast lane, replied before = No: name-only notice, no email, saved row, no seat/poster/calendar", async ({ page }) => {
  const g = guest("Grace");
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "no", first: g.firstName, surname: g.surname, reason: "Away that weekend" });

  const form = page.locator("#fast-form");
  await expect(form.getByText(NAME_ONLY_NOTICE)).toBeVisible();
  await expect(form.getByLabel("Email", { exact: true })).toBeHidden(); // hidden fields stay in the DOM
  await submitFastLane(page);

  await expectDeclineConfirmation(page, "Grace");
  await expect(page.getByLabel("Your code")).toHaveCount(0);
  const row = await getDecline(g);
  expect(row).toMatchObject({ firstName: "Grace", surname: g.surname, reason: "Away that weekend" });
});

test("fast lane, replied before = Yes: email + code then Noted, with no seat, poster or calendar", async ({ page }) => {
  const email = uniqueEmail("away");
  emails.push(email);
  const g = guest("Grace"); // never saved on this path; the cleanup is a harmless no-op
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "yes", first: g.firstName, surname: g.surname, email });
  await submitFastLane(page);
  await waitForCodeSent(page);
  await enterCode(page, await fetchCode(email));

  const card = page.locator("#card");
  await expect(card.getByRole("heading", { name: "Noted, Grace" })).toBeVisible();
  await expect(card.locator("p.kicker")).toHaveText(/^reply saved$/i);
  await expect(card.getByText("You are down as not coming. Use the same email to change your answer.")).toBeVisible();
  await expectNoKeepsake(page);
  await expect(page.getByText("See you on matchday")).toBeHidden();
  expect(await getDecline(g)).toBeNull(); // the email path writes to guests, never to declines
});

test("a reason with a link shows an inline message and calls submitDecline zero times", async ({ page }) => {
  const g = guest("Ada");
  const calls = countDeclineCalls(page);
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "no", first: g.firstName, surname: g.surname, reason: "see https://example.com" });
  await submitFastLane(page);

  await expect(page.locator("#fast-form").getByText("Please leave links out.")).toBeVisible();
  await expect(page.locator("#fast-form")).toBeVisible();
  expect(calls()).toBe(0);
  expect(await getDecline(g)).toBeNull();
});

test("decline failures show plain lines and Try again retries", async ({ page }) => {
  const g = guest("Mary");
  // Mocked on purpose: the real rate limits (50/day global, 200 rows) can't be triggered safely against a shared backend.
  const replies = [{ status: "rate_limited" }, { status: "service_unavailable" }, { status: "saved" }];
  let calls = 0;
  await page.route("**/api/action", async (route) => {
    if (!(route.request().postData() ?? "").includes(SUBMIT)) return route.continue();
    const value = replies[Math.min(calls, replies.length - 1)];
    calls += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", value, logLines: [] }) });
  });
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "no", first: g.firstName, surname: g.surname });
  await submitFastLane(page);

  const card = page.locator("#card");
  await expect(card.getByText("A lot of replies are coming in right now. Choose Check my answers, pick Yes, use my email, and I'll send you a code instead.")).toBeVisible();
  await card.getByRole("button", { name: "Try again" }).click();
  await expect(card.getByText("Replying with just your name isn't open right now. Choose Check my answers, pick Yes, use my email, and I'll send you a code instead.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Check my answers" })).toBeVisible();
  await card.getByRole("button", { name: "Try again" }).click();
  await expectDeclineConfirmation(page, "Mary");
  expect(calls).toBe(3);
});

test("kill switch: Check my answers, answer Yes, and the Email field is the way out", async ({ page }) => {
  const g = guest("Mary");
  await page.route("**/api/action", async (route) => {
    if (!(route.request().postData() ?? "").includes(SUBMIT)) return route.continue();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", value: { status: "service_unavailable" }, logLines: [] }) });
  });
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "no", first: g.firstName, surname: g.surname });
  await submitFastLane(page);

  const card = page.locator("#card");
  await expect(card.getByText("Replying with just your name isn't open right now. Choose Check my answers, pick Yes, use my email, and I'll send you a code instead.")).toBeVisible();
  await card.getByRole("button", { name: "Check my answers" }).click();
  const form = page.locator("#fast-form");
  await form.getByRole("radiogroup", { name: "Did you say Yes or Not sure here before?" }).getByRole("radio", { name: "Yes, use my email", exact: true }).click();
  await expect(form.getByLabel("Email", { exact: true })).toBeVisible();
});
