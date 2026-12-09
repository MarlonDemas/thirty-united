import { test, expect, type Browser } from "@playwright/test";
import { deleteDecline, fetchCode, resetDeclineLimits, resetLimits } from "./mail-code";
import { MOBILE, openReply, fillFastLane, submitFastLane, enterCode, waitForCodeSent, uniqueEmail, uniqueSurname } from "./helpers";

// The host dashboard (/host/). The local deployment's HOST_KEY comes from the shell at run time (E2E_HOST_KEY); it is never
// written in the repo. Fake guests are seeded through the real reply flows below, on the local deployment only.
const HOST_KEY = process.env.E2E_HOST_KEY ?? "";

test.use(MOBILE);
test.describe.configure({ mode: "serial", timeout: 90_000 });

const guests = {
  yes: { first: "Hosty", surname: uniqueSurname(), email: uniqueEmail("host-yes") },
  maybe: { first: "Mabel", surname: uniqueSurname(), email: uniqueEmail("host-maybe") },
  no: { first: "Nora", surname: uniqueSurname(), email: uniqueEmail("host-no") },
};
const decline = { firstName: "Dana", surname: uniqueSurname() };

async function reply(browser: Browser, attending: "yes" | "maybe" | "no", g: { first: string; surname: string; email: string }) {
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();
  try {
    await openReply(page);
    await fillFastLane(page, { attending, first: g.first, surname: g.surname, email: g.email, team: "Neutral" });
    await submitFastLane(page);
    await waitForCodeSent(page);
    await enterCode(page, await fetchCode(g.email));
    await expect(page.locator("#card p.kicker")).toHaveText(/^(signed|pencilled in|reply saved)$/i);
  } finally {
    await ctx.close();
  }
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  for (const a of ["yes", "maybe", "no"] as const) await reply(browser, a, guests[a]);
  const ctx = await browser.newContext(MOBILE);
  const page = await ctx.newPage();
  await openReply(page);
  await fillFastLane(page, { attending: "no", repliedBefore: "no", first: decline.firstName, surname: decline.surname });
  await submitFastLane(page);
  await expect(page.locator("#card").getByRole("heading", { name: "Noted, Dana" })).toBeVisible();
  await ctx.close();
});

test.afterAll(async () => {
  await deleteDecline(decline);
  await resetDeclineLimits();
  for (const g of Object.values(guests)) await resetLimits(g.email);
});

test("no key: only the key form, no guest data in the DOM", async ({ page }) => {
  await page.goto("/host/");
  await expect(page.getByLabel("Host key")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open dashboard" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const g of Object.values(guests)) expect(html).not.toContain(g.surname);
  expect(html).not.toContain("@");
  await expect(page.locator("meta[name=robots]")).toHaveAttribute("content", "noindex, nofollow");
});

test("a wrong key says so and stays on the form", async ({ page }) => {
  await page.goto("/host/");
  await page.getByLabel("Host key").fill("not-the-host-key-" + "x".repeat(30));
  await page.getByRole("button", { name: "Open dashboard" }).click();
  await expect(page.getByText("That key didn't work.")).toBeVisible();
  await expect(page.getByLabel("Host key")).toHaveValue("");
  expect(await page.evaluate(() => document.body.innerHTML.includes("Lovelace"))).toBe(false);
});

test("a switched-off dashboard says so", async ({ page }) => {
  // Mocked: the local deployment keeps its HOST_KEY set for the other specs.
  await page.route("**/api/action", async (route) => {
    if (!(route.request().postData() ?? "").includes("host:dashboard")) return route.continue();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "success", value: { status: "service_unavailable" }, logLines: [] }) });
  });
  await page.goto("/host/");
  await page.getByLabel("Host key").fill("any-key-" + "x".repeat(30));
  await page.getByRole("button", { name: "Open dashboard" }).click();
  await expect(page.getByText("The dashboard is switched off.")).toBeVisible();
});

test.describe("with the local host key", () => {
  test.skip(!HOST_KEY, "set E2E_HOST_KEY to the local deployment's HOST_KEY");

  test("the right key shows the headcount and the seeded names, with no email address and no stored key", async ({ page }) => {
    await page.goto("/host/");
    await page.getByLabel("Host key").fill(HOST_KEY);
    await page.getByRole("button", { name: "Open dashboard" }).click();

    const hero = page.getByRole("region", { name: "Headcount" });
    await expect(hero).toBeVisible();
    for (const label of ["Expected on the night", "Yes", "Maybe", "No", "plus-ones", "If every Maybe comes"]) await expect(hero).toContainText(label);
    for (const g of Object.values(guests)) await expect(page.getByText(`${g.first} ${g.surname}`).first()).toBeVisible();
    await expect(page.getByText(`${decline.firstName} ${decline.surname}`)).toBeVisible();
    await expect(page.getByText("Self-reported and unverified")).toBeVisible();

    // No email (or any @) anywhere in the page body, text or attributes (the dev server adds an @vite script to the head).
    expect(await page.evaluate(() => document.body.innerHTML.includes("@"))).toBe(false);

    // The key is in memory only.
    const where = await page.evaluate((k) => ({
      url: location.href.includes(k),
      local: JSON.stringify({ ...localStorage }).includes(k) || localStorage.length > 0,
      session: JSON.stringify({ ...sessionStorage }).includes(k) || sessionStorage.length > 0,
      cookie: document.cookie.length > 0,
      dom: document.body.innerHTML.includes(k),
    }), HOST_KEY);
    expect(where).toEqual({ url: false, local: false, session: false, cookie: false, dom: false });
    expect(new URL(page.url()).search + new URL(page.url()).hash).toBe("");
  });

  test("filters narrow the list, Refresh keeps the view, a reload asks for the key again", async ({ page }) => {
    await page.goto("/host/");
    await page.getByLabel("Host key").fill(HOST_KEY);
    await page.getByRole("button", { name: "Open dashboard" }).click();
    const list = page.locator("ul.list").nth(1); // the full reply list; the first is "Still deciding"
    await expect(list).toContainText(guests.yes.surname);

    await page.getByRole("button", { name: /^Maybe \d+$/ }).click();
    await expect(list).toContainText(guests.maybe.surname);
    await expect(list).not.toContainText(guests.yes.surname);
    await page.getByRole("button", { name: /^No \d+$/ }).click();
    await expect(list).toContainText(guests.no.surname);
    await expect(list).not.toContainText(guests.maybe.surname);
    await page.getByRole("button", { name: /^All \d+$/ }).click();
    await expect(list).toContainText(guests.yes.surname);

    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    await expect(list).toContainText(guests.yes.surname);

    await page.reload();
    await expect(page.getByLabel("Host key")).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh" })).toHaveCount(0);
  });

  test("hero, For the table, Still deciding, chip counts, Copy names and Lock", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are granted for chromium");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/host/");
    await page.getByLabel("Host key").fill(HOST_KEY);
    const resp = page.waitForResponse((r) => r.url().endsWith("/api/action") && (r.request().postData() ?? "").includes("host:dashboard"));
    await page.getByRole("button", { name: "Open dashboard" }).click();
    const rows: { name: string; surname: string; attending: string; plusOne: boolean; plusOneName: string | null }[] = (await (await resp).json()).value.guests;

    // Counted here from the rows the action returned, independently of the page.
    const yes = rows.filter((g) => g.attending === "yes"), maybe = rows.filter((g) => g.attending === "maybe"), no = rows.filter((g) => g.attending === "no");
    const yesPlus = yes.filter((g) => g.plusOne).length;
    const expected = yes.length + yesPlus;
    const ifMaybe = expected + maybe.length + maybe.filter((g) => g.plusOne).length;

    const hero = page.getByRole("region", { name: "Headcount" });
    await expect(hero.locator(".big")).toHaveText(String(expected));
    await expect(hero.locator(".cap")).toContainText(`${yes.length} Yes + ${yesPlus} plus-ones`);
    await expect(hero.locator(".split")).toHaveAttribute("aria-hidden", "true");
    await expect(hero.locator(".legend")).toHaveText(`${yes.length}Yes${maybe.length}Maybe${no.length}No`);
    await expect(hero).toContainText(`If every Maybe comes: ${ifMaybe}`);
    await expect(page.getByText(/^Updated \d+ \w+, \d\d:\d\d SAST$/)).toBeVisible();

    // For the table: one numbered line per seat, and the same number as the hero.
    await expect(page.getByText(`Everyone saying Yes, with their plus-one. ${expected} seats.`)).toBeVisible();
    await expect(page.locator("ol.table > li")).toHaveCount(expected);
    await expect(page.locator("ol.table")).toContainText(`${guests.yes.first} ${guests.yes.surname}`);
    await page.getByRole("button", { name: `Copy names (${expected})` }).click();
    await expect(page.getByText("Copied", { exact: true })).toBeVisible();
    const clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip.split("\n")).toHaveLength(expected);
    expect(clip.split("\n")[0]).toMatch(/^1\. \S/);
    expect(clip).not.toContain("@");

    // Still deciding: Maybe replies only.
    await expect(page.getByRole("heading", { name: `Still deciding (${maybe.length})` })).toBeVisible();
    const deciding = page.locator("ul.list").first();
    await expect(deciding.locator("li")).toHaveCount(maybe.length);
    await expect(deciding).toContainText(guests.maybe.surname);
    await expect(deciding).not.toContainText(guests.yes.surname);
    await expect(deciding).not.toContainText(guests.no.surname);
    await expect(deciding.locator(".pill:not(.maybe)")).toHaveCount(0);
    await expect(deciding.locator(".meta").first()).toContainText(/SAST · (today|\d+ days? ago)$/);

    // Chips carry counts.
    for (const [label, n] of [["All", rows.length], ["Yes", yes.length], ["Maybe", maybe.length], ["No", no.length]] as const)
      await expect(page.getByRole("button", { name: `${label} ${n}`, exact: true })).toBeVisible();

    // Refresh keeps everything and keeps the stamp; Lock removes every section.
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
    await expect(hero.locator(".big")).toHaveText(String(expected));
    await page.getByRole("button", { name: "Lock" }).click();
    await expect(page.getByLabel("Host key")).toBeVisible();
    for (const sel of [".hero", "ol.table", "button.copy", ".chips", ".split", ".copied"]) await expect(page.locator(sel)).toHaveCount(0);
    for (const text of ["For the table", "Still deciding", "Expected on the night", "Updated", guests.yes.surname, guests.maybe.surname]) await expect(page.getByText(text)).toHaveCount(0);
    const html = await page.evaluate(() => document.body.innerHTML);
    for (const g of Object.values(guests)) expect(html).not.toContain(g.surname);
  });

  test("Copy names says so when the clipboard is unavailable", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true }));
    await page.goto("/host/");
    await page.getByLabel("Host key").fill(HOST_KEY);
    await page.getByRole("button", { name: "Open dashboard" }).click();
    await page.getByRole("button", { name: /^Copy names \(\d+\)$/ }).click();
    await expect(page.getByText("Couldn't copy")).toBeVisible();
  });
});
