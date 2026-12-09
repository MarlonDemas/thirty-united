import { describe, expect, it } from "vitest";
import { toCsv } from "../../scripts/export-rsvps.mjs";

const csvFor = (field: string, value: string): string => {
  const lines = (toCsv([{ ticketNo: 1, [field]: value }]) as string).trim().split("\n");
  return lines[1];
};
const teamCell = (v: string) => csvFor("team", v).split(",")[9];

describe("export-rsvps cell escaping", () => {
  it.each(["=1+1", "@SUM(A1)", "-1-1", "+1+1", "-1+cmd", "+27 82 (123) 4567", "1-1"])(
    "neutralises %j unless it is a single plain number",
    (v) => {
      const out = teamCell(v);
      if (/^-?\d+(\.\d+)?$/.test(v)) expect(out).toBe(v);
      else if (/^[=@+-]/.test(v)) expect(out).toBe(`'${v}`);
    },
  );
  it("leaves single plain numbers alone", () => {
    expect(teamCell("-5")).toBe("-5");
    expect(teamCell("-5.25")).toBe("-5.25");
    expect(teamCell("42")).toBe("42");
  });
  it("prefixes signed numbers with extra operators", () => {
    expect(teamCell("-1-1")).toBe("'-1-1");
    expect(teamCell("+1")).toBe("'+1");
    expect(teamCell("-1.")).toBe("'-1.");
  });
  it("prefixes tab/cr leading values", () => {
    expect(teamCell("\tx")).toBe("'\tx");
  });
});
