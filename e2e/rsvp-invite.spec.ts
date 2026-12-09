import { test, expect } from "@playwright/test";
import { MOBILE, openInvite, openReply } from "./helpers";
import { EVENT } from "../src/matchday/config.js";

test.use(MOBILE);
test.describe.configure({ timeout: 60_000 });

const GIFT = "Pull the ribbon to open your invitation";

test("the gift box comes first: the programme stays hidden until the ribbon is pulled", async ({ page }) => {
  await openInvite(page);
  await expect(page.getByRole("button", { name: GIFT })).toBeVisible();
  await expect(page.locator("#inv")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);   // hidden content is out of the accessibility tree
});

test("pulling the ribbon opens onto the cover with the facts from config.js", async ({ page }) => {
  await openReply(page);
  const h1 = page.getByRole("heading", { level: 1 });
  await expect(h1).toHaveText("Makes turns thirty");
  await expect(page.locator(".cover .tag")).toHaveText(EVENT.tagline.replace(/\.\s+/, ".\n"));
  await expect(page.locator(".cover .fixture")).toContainText(EVENT.venueShort);
  await expect(page.locator(".rows .row-line")).toContainText([EVENT.date, EVENT.kickOff, EVENT.venue, EVENT.after]);
  await expect(page.getByText(EVENT.dressCode, { exact: true })).toBeVisible();
  await expect(page.getByText(/^\d+ days? to go\.$/)).toHaveCount(1);
  await expect(page.locator("#card #fast-form")).toBeVisible();
});

test("dragging the tag down opens the box too", async ({ page }) => {
  await openInvite(page);
  const tag = page.locator(".g-tag");
  const box = (await tag.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator("#gate")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
});

test("a short drag springs back and leaves the box closed", async ({ page }) => {
  await openInvite(page);
  const tag = page.locator(".g-tag");
  const box = (await tag.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + 25, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect(page.locator("#gate")).not.toHaveClass(/open/);
});

test("reduced motion opens the box at once", async ({ browser }) => {
  const ctx = await browser.newContext({ ...MOBILE, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await openInvite(page);
  await page.getByRole("button", { name: GIFT }).click();
  await expect(page.locator("#gate")).toHaveCount(0, { timeout: 500 });
  await ctx.close();
});

test("no game, three.js or canvas is ever loaded", async ({ page }) => {
  const heavy: string[] = [];
  page.on("request", (r) => {
    if (/three|game|scene|stadium|\/world\/(textures|models|hdri)/i.test(new URL(r.url()).pathname)) heavy.push(r.url());
  });
  await openReply(page);
  expect(heavy).toEqual([]);
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("the map loads from Google only after a tap on Show map", async ({ page }) => {
  const google: string[] = [];
  page.on("request", (r) => { if (new URL(r.url()).hostname.endsWith("google.com")) google.push(r.url()); });
  await page.route(/^https:\/\/([^/]+\.)?google\.com\//, (route) => route.abort());   // CI does not depend on Google
  await openReply(page);
  await expect(page.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", EVENT.map.google);
  await expect(page.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/place\/CORNER\+DECK\/@-33\.8505032,18\.6936346,17z\/(?!.*(entry=|g_ep|skid))/);
  await expect(page.getByRole("link", { name: "Apple Maps" })).toHaveAttribute("href", EVENT.map.apple);
  await expect(page.getByRole("link", { name: "Waze" })).toHaveAttribute("href", "https://waze.com/ul?ll=-33.8505032,18.6936346&navigate=yes");
  await expect(page.getByRole("link", { name: "Waze" })).toHaveAttribute("href", EVENT.map.waze);
  for (const name of ["Google Maps", "Apple Maps", "Waze"]) {
    const link = page.getByRole("link", { name });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  }
  await expect(page.getByText("Loads Google Maps.")).toBeVisible();
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(google).toEqual([]);
  await page.getByRole("button", { name: "Show map" }).click();
  const frame = page.locator("iframe");
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute("src", EVENT.map.embed);
  await expect(frame).toHaveAttribute("title", "Map of Corner Deck, Brackenfell");
  await expect(page.getByRole("region", { name: "Map of Corner Deck" })).toBeFocused();
  await expect.poll(() => google.length).toBeGreaterThan(0);
});

test("a dark device setting gets the night edition pictures", async ({ browser }) => {
  const ctx = await browser.newContext({ ...MOBILE, colorScheme: "dark" });
  const page = await ctx.newPage();
  await openReply(page);
  const img = page.locator(".lights img");
  await img.scrollIntoViewIfNeeded();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.currentSrc)).toMatch(/floodlights-dark/);
  await ctx.close();
});
