import { describe, expect, it } from "vitest";

import {
  formatTodayDay,
  TODAY_DATE_LABEL,
  TODAY_DESTINATION,
} from "./today-links";

describe("Today links on mobile", () => {
  it("sends claim reviews to the Claims tab and interview prep to its screen", () => {
    expect(TODAY_DESTINATION.reviewClaim).toBe("claims");
    expect(TODAY_DESTINATION.prepareInterview).toBe("interview");
  });

  it("shows the same dates as the web queue", () => {
    expect(TODAY_DESTINATION.replyInvitation).toBe("applications");
    expect(TODAY_DESTINATION.replyReminder).toBe("applications");
    expect(TODAY_DATE_LABEL.replyInvitation).toBe("due");
    expect(TODAY_DATE_LABEL.replyReminder).toBe("due");
    expect(TODAY_DATE_LABEL.followUp).toBe("due");
    expect(TODAY_DATE_LABEL.approveApplication).toBeNull();
  });

  it("formats a day in the reader's locale and rejects bad dates", () => {
    expect(formatTodayDay("2026-11-19T10:00:00Z", "en")).toMatch(/Nov/);
    expect(formatTodayDay("not a date", "en")).toBeNull();
  });
});
