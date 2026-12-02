import { describe, expect, it } from "vitest";

import { deadlineInput, deadlineInstants } from "../reply-deadline";

describe("employer deadline time zones", () => {
  it.each([
    ["2026-07-01T10:00", "America/New_York", "2026-07-01T14:00:00.000Z"],
    ["2026-12-01T10:00", "America/New_York", "2026-12-01T15:00:00.000Z"],
    ["2026-12-01T10:00", "Asia/Riyadh", "2026-12-01T07:00:00.000Z"],
    ["2026-12-01T10:00", "Asia/Kathmandu", "2026-12-01T04:15:00.000Z"],
  ])("round-trips %s in %s", (wallClock, zone, expected) => {
    expect(deadlineInstants(wallClock, zone)).toEqual([expected]);
    expect(deadlineInput(expected, zone)).toBe(wallClock);
  });

  it("rejects the spring gap and offers both offsets for the autumn fold", () => {
    expect(deadlineInstants("2026-03-08T02:30", "America/New_York")).toEqual(
      [],
    );
    const alternatives = deadlineInstants(
      "2026-11-01T01:30",
      "America/New_York",
    );
    expect(alternatives).toEqual([
      "2026-11-01T05:30:00.000Z",
      "2026-11-01T06:30:00.000Z",
    ]);
    for (const at of alternatives)
      expect(deadlineInput(at, "America/New_York")).toBe("2026-11-01T01:30");
  });

  it("handles a half-hour transition and an entire skipped local date", () => {
    expect(deadlineInstants("2026-04-05T01:45", "Australia/Lord_Howe")).toEqual(
      ["2026-04-04T14:45:00.000Z", "2026-04-04T15:15:00.000Z"],
    );
    expect(deadlineInstants("2011-12-30T12:00", "Pacific/Apia")).toEqual([]);
  });
});
