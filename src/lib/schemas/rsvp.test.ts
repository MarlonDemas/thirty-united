import { describe, expect, it } from "vitest"
import {
  cleanCode,
  emptyForm,
  isValidEmail,
  mapBackendErrors,
  toPayload,
  type RsvpFormValues,
} from "./rsvp"
import { rsvpFormSchema } from "./rsvpSchema"

const yes = (over: Partial<RsvpFormValues> = {}): RsvpFormValues => ({
  ...emptyForm("yes"),
  firstName: "Thandi",
  surname: "Nkosi",
  email: "thandi@example.com",
  sport: "football",
  team: "Orlando Pirates",
  ...over,
})

const errorsOf = (v: RsvpFormValues) => {
  const r = rsvpFormSchema.safeParse(v)
  if (r.success) return {}
  return Object.fromEntries(r.error.issues.map((i) => [String(i.path[0]), i.message]))
}

describe("isValidEmail", () => {
  it.each(["a@b.co", "  Thandi@Example.COM ", "first.last+tag@sub.example.org"])("accepts %j", (e) => {
    expect(isValidEmail(e)).toBe(true)
  })
  it.each(["", "a", "a@b", "a@@b.co", "@b.co", "a@b.c", "a b@c.co", "a@-b.co"])("rejects %j", (e) => {
    expect(isValidEmail(e)).toBe(false)
  })
})

describe("rsvpFormSchema", () => {
  it("accepts a complete Yes answer", () => {
    expect(errorsOf(yes())).toEqual({})
  })

  it("only needs names and email for No", () => {
    const v = { ...emptyForm("no"), firstName: "Sipho", surname: "Dlamini", email: "s@example.com" }
    expect(errorsOf(v)).toEqual({})
    expect(errorsOf({ ...v, email: "nope" }).email).toBeDefined()
  })

  it("requires names, sport and team for Yes and Maybe", () => {
    const e = errorsOf({ ...emptyForm("maybe") })
    expect(Object.keys(e).sort()).toEqual(["email", "firstName", "sport", "surname", "team"])
  })

  it("trims before checking required fields", () => {
    expect(errorsOf(yes({ firstName: "   " })).firstName).toBeDefined()
    expect(errorsOf(yes({ team: "  " })).team).toBeDefined()
  })

  it("enforces bounds: name 100, team 150, other sport 60, text 500", () => {
    expect(errorsOf(yes({ firstName: "a".repeat(100) })).firstName).toBeUndefined()
    expect(errorsOf(yes({ firstName: "a".repeat(101) })).firstName).toBeDefined()
    expect(errorsOf(yes({ surname: "a".repeat(101) })).surname).toBeDefined()
    expect(errorsOf(yes({ preferredName: "a".repeat(101) })).preferredName).toBeDefined()
    expect(errorsOf(yes({ team: "a".repeat(150) })).team).toBeUndefined()
    expect(errorsOf(yes({ team: "a".repeat(151) })).team).toBeDefined()
    expect(errorsOf(yes({ sport: "other", otherSport: "a".repeat(61) })).otherSport).toBeDefined()
  })

  it("requires the other sport only when sport is other, and forbids it otherwise", () => {
    expect(errorsOf(yes({ sport: "other", team: "Proteas" })).otherSport).toBeDefined()
    expect(errorsOf(yes({ sport: "other", team: "Proteas", otherSport: "Cricket" }))).toEqual({})
    expect(errorsOf(yes({ otherSport: "Cricket" })).otherSport).toBeDefined()
  })

  it("allows a plus-one name only with a plus one, and keeps it optional", () => {
    expect(errorsOf(yes({ plusOne: true }))).toEqual({})
    expect(errorsOf(yes({ plusOne: true, plusOneName: "Lerato" }))).toEqual({})
    expect(errorsOf(yes({ plusOne: false, plusOneName: "Lerato" })).plusOneName).toBeDefined()
  })

  it("accepts accents and diacritics in names", () => {
    expect(errorsOf(yes({ firstName: "Zoë", surname: "Müller-Ndlovu" }))).toEqual({})
  })
})

describe("toPayload", () => {
  it("keeps only names and attending for No", () => {
    const v = { ...emptyForm("no"), firstName: " Sipho ", surname: "Dlamini", email: "s@example.com", team: "x" }
    expect(toPayload(v)).toEqual({ firstName: "Sipho", surname: "Dlamini", attending: "no" })
  })

  it("trims, drops blanks and strips inapplicable fields", () => {
    const p = toPayload(
      yes({
        preferredName: " ",
        plusOne: false,
        plusOneName: "ignored",
        otherSport: "ignored",
      }),
    )
    expect(p).toEqual({
      firstName: "Thandi",
      surname: "Nkosi",
      attending: "yes",
      plusOne: false,
      sport: "football",
      team: "Orlando Pirates",
    })
  })

  it("keeps the plus-one name when it applies", () => {
    const p = toPayload(
      yes({ plusOne: true, plusOneName: "Lerato" }),
    )
    expect(p.plusOneName).toBe("Lerato")
    expect(p).not.toHaveProperty("email")
  })
})

describe("mapBackendErrors", () => {
  it("maps backend keys to friendly field copy", () => {
    const m = mapBackendErrors({
      firstName: "Required",
      team: "Max 150 characters",
      email: "Enter a valid email",
      code: "Enter the 6-digit code",
    })
    expect(m.firstName).toMatch(/first name/i)
    expect(m.team).toContain("150")
    expect(m.email).toMatch(/email/i)
    expect(m.code).toMatch(/6-digit/)
  })
})

describe("cleanCode", () => {
  it("strips spaces and dashes and caps at six digits", () => {
    expect(cleanCode("123 456")).toBe("123456")
    expect(cleanCode("123-456-789")).toBe("123456")
    expect(cleanCode("ab1c2")).toBe("12")
  })
})
