import { v, type Infer } from "convex/values";
import { action, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { checkInviteKey } from "./lib/inviteGate";
import { MAX_DECLINES } from "./lib/limits";
import { attendingValidator } from "./schema";

// Read-only host dashboard (phone). One public ACTION, not a query: it checks HOST_KEY before any read, and a
// query would be subscribable and cached by the client. HOST_KEY is its own secret, separate from INVITE_KEY
// (the guest link key), so a guest's invite link can never open this. It never throws for auth, never echoes the
// submitted key, and never logs args or results. The reply is an explicit allowlist (see `returns`), never a spread
// of the stored rows: no email, WhatsApp, fun fact, how-they-know-Makes, notice version, reason, nameKey or _id.

const MIN_HOST_KEY_LENGTH = 32;
const MAX_GUESTS = 1000;

const summaryValidator = v.object({
  yes: v.number(),
  maybe: v.number(),
  no: v.number(),
  plusOnes: v.number(),
  expectedHeadcount: v.number(),
});

const guestValidator = v.object({
  name: v.string(), // preferredName, else firstName
  surname: v.string(),
  attending: attendingValidator,
  plusOne: v.boolean(),
  plusOneName: v.union(v.string(), v.null()),
  team: v.union(v.string(), v.null()),
  ticketNo: v.number(),
  updatedAt: v.number(), // last reply time (ms since epoch)
});

const declineValidator = v.object({
  firstName: v.string(),
  surname: v.string(),
  createdAt: v.number(),
});

/** Allowlisted guest and decline rows. Internal: only `dashboard` calls it, after the key check. */
export const rows = internalQuery({
  args: {},
  returns: v.object({ guests: v.array(guestValidator), declines: v.array(declineValidator) }),
  handler: async (ctx) => {
    const guests = await ctx.db.query("guests").take(MAX_GUESTS);
    const declines = await ctx.db.query("declines").take(MAX_DECLINES);
    return {
      guests: guests.map((g) => ({
        name: g.preferredName?.trim() || g.firstName,
        surname: g.surname,
        attending: g.attending,
        plusOne: g.plusOne ?? false,
        plusOneName: g.plusOneName ?? null,
        team: g.team ?? null,
        ticketNo: g.ticketNo,
        updatedAt: g.updatedAt,
      })),
      declines: declines.map((d) => ({
        firstName: d.firstName,
        surname: d.surname,
        createdAt: d.createdAt,
      })),
    };
  },
});

const dashboardResult = v.union(
  v.object({
    status: v.literal("ok"),
    summary: summaryValidator,
    guests: v.array(guestValidator),
    declines: v.array(declineValidator),
  }),
  v.object({ status: v.literal("denied") }),
  v.object({ status: v.literal("service_unavailable") }),
);

export const dashboard = action({
  args: { key: v.string() },
  returns: dashboardResult,
  handler: async (ctx, args): Promise<Infer<typeof dashboardResult>> => {
    const hostKey = process.env.HOST_KEY;
    const pepper = process.env.OTP_PEPPER;
    // Fail closed: unset, short, or the same value as the guest invite key.
    if (
      !hostKey ||
      !pepper ||
      hostKey.length < MIN_HOST_KEY_LENGTH ||
      hostKey === process.env.INVITE_KEY
    ) {
      return { status: "service_unavailable" as const };
    }
    const gate = await checkInviteKey(args.key, hostKey, pepper);
    if (gate === "service_unavailable") return { status: "service_unavailable" as const };
    if (gate !== "ok") return { status: "denied" as const };

    const full = await ctx.runQuery(internal.admin.summary, {});
    // Only what the page renders; admin.summary also carries teams, total and declinesUnverified.
    const summary: Infer<typeof summaryValidator> = {
      yes: full.yes,
      maybe: full.maybe,
      no: full.no,
      plusOnes: full.plusOnes,
      expectedHeadcount: full.expectedHeadcount,
    };
    const { guests, declines }: { guests: Infer<typeof guestValidator>[]; declines: Infer<typeof declineValidator>[] } =
      await ctx.runQuery(internal.host.rows, {});
    return { status: "ok" as const, summary, guests, declines };
  },
});
