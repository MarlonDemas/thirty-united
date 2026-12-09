import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import { newTest, PEPPER } from "./test.setup";

const HOST_KEY = "h".repeat(40);
const INVITE = "test-invite-key-not-a-secret";

const GUEST_KEYS = ["attending", "name", "plusOne", "plusOneName", "surname", "team", "ticketNo", "updatedAt"];
const DECLINE_KEYS = ["createdAt", "firstName", "surname"];

async function seed() {
  const t = newTest();
  await t.run(async (ctx) => {
    await ctx.db.insert("guests", {
      email: "ada@example.com",
      firstName: "Ada",
      surname: "Lovelace",
      preferredName: "Addie",
      attending: "yes",
      plusOne: true,
      plusOneName: "Charles",
      sport: "football",
      team: "Arsenal",
      funFact: "FUN-FACT-SECRET",
      howKnowMakes: "HOW-SECRET",
      noticeVersion: "NOTICE-SECRET",
      whatsapp: "+27000000000",
      ticketNo: 1,
      createdAt: 1000,
      updatedAt: 2000,
    });
    await ctx.db.insert("guests", {
      email: "bob@example.com",
      firstName: "Bob",
      surname: "Byron",
      attending: "maybe",
      ticketNo: 2,
      createdAt: 1500,
      updatedAt: 3000,
    });
    await ctx.db.insert("guests", {
      email: "cy@example.com",
      firstName: "Cy",
      surname: "Cole",
      attending: "no",
      ticketNo: 3,
      createdAt: 1600,
      updatedAt: 1600,
    });
    await ctx.db.insert("declines", {
      firstName: "Dee",
      surname: "Dunn",
      nameKey: "dee|dunn",
      reason: "REASON-SECRET",
      noticeVersion: "NOTICE-SECRET",
      createdAt: 4000,
      updatedAt: 4000,
    });
  });
  return t;
}

beforeEach(() => {
  vi.stubEnv("OTP_PEPPER", PEPPER);
  vi.stubEnv("INVITE_KEY", INVITE);
  vi.stubEnv("HOST_KEY", HOST_KEY);
});
afterEach(() => vi.unstubAllEnvs());

const call = (t: ReturnType<typeof newTest>, key: string) => t.action(api.host.dashboard, { key });

describe("host.dashboard", () => {
  const refused: [string, () => void, string, "denied" | "service_unavailable"][] = [
    ["HOST_KEY unset", () => vi.stubEnv("HOST_KEY", undefined), HOST_KEY, "service_unavailable"],
    ["OTP_PEPPER unset", () => vi.stubEnv("OTP_PEPPER", undefined), HOST_KEY, "service_unavailable"],
    ["HOST_KEY short", () => vi.stubEnv("HOST_KEY", "short-key"), "short-key", "service_unavailable"],
    ["HOST_KEY one under the minimum", () => vi.stubEnv("HOST_KEY", "k".repeat(31)), "k".repeat(31), "service_unavailable"],
    ["HOST_KEY equal to INVITE_KEY", () => vi.stubEnv("INVITE_KEY", HOST_KEY), HOST_KEY, "service_unavailable"],
    ["empty key", () => {}, "", "denied"],
    ["wrong key", () => {}, "w".repeat(40), "denied"],
    ["overlong key", () => {}, HOST_KEY.padEnd(257, "x"), "denied"],
  ];
  for (const [name, setup, key, status] of refused) {
    it(`${name}: ${status} with no data keys`, async () => {
      const t = await seed();
      setup();
      const res = await call(t, key);
      expect(res).toEqual({ status });
      expect(Object.keys(res)).toEqual(["status"]);
      expect(JSON.stringify(res)).not.toMatch(/Ada|Lovelace|example\.com/);
    });
  }

  it("the right key returns exactly the allowlisted fields and the seeded counts", async () => {
    const t = await seed();
    const res = await call(t, HOST_KEY);
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(Object.keys(res).sort()).toEqual(["declines", "guests", "status", "summary"]);
    expect(Object.keys(res.summary).sort()).toEqual(["expectedHeadcount", "maybe", "no", "plusOnes", "yes"]);
    expect(res.summary).toEqual({ yes: 1, maybe: 1, no: 1, plusOnes: 1, expectedHeadcount: 2 });
    expect(res.summary).not.toHaveProperty("teams");
    expect(res.guests).toHaveLength(3);
    expect(res.declines).toHaveLength(1);
    for (const g of res.guests) expect(Object.keys(g).sort()).toEqual(GUEST_KEYS);
    expect(Object.keys(res.declines[0]).sort()).toEqual(DECLINE_KEYS);
    const ada = res.guests.find((g) => g.surname === "Lovelace");
    expect(ada).toEqual({
      name: "Addie",
      surname: "Lovelace",
      attending: "yes",
      plusOne: true,
      plusOneName: "Charles",
      team: "Arsenal",
      ticketNo: 1,
      updatedAt: 2000,
    });
    expect(res.guests.find((g) => g.surname === "Byron")).toMatchObject({ name: "Bob", plusOne: false, plusOneName: null, team: null });
    expect(res.declines[0]).toEqual({ firstName: "Dee", surname: "Dunn", createdAt: 4000 });
    // None of the withheld fields appears anywhere in the response.
    expect(JSON.stringify(res)).not.toMatch(/example\.com|SECRET|27000000000|nameKey|_id|_creationTime/);
  });

  it("the guest invite key is not a host key", async () => {
    const t = await seed();
    expect(await call(t, INVITE)).toEqual({ status: "denied" });
  });
});
