import { describe, expect, it } from "vitest";

import { visibleErrorDetails } from "../error-details";

const failure = Object.assign(
  new Error('relation "user" does not exist at /srv/app/db.ts'),
  { digest: "4021338572" },
);

describe("error boundary details", () => {
  it("shows only the digest in production", () => {
    expect(visibleErrorDetails(failure, false)).toEqual({
      message: undefined,
      stack: undefined,
      digest: "4021338572",
    });
  });

  it("shows message and stack in development", () => {
    const details = visibleErrorDetails(failure, true);
    expect(details.message).toBe(failure.message);
    expect(details.stack).toBe(failure.stack);
    expect(details.digest).toBe("4021338572");
  });

  it("shows nothing extra for an error without a digest in production", () => {
    expect(visibleErrorDetails(new Error("boom"), false)).toEqual({
      message: undefined,
      stack: undefined,
      digest: undefined,
    });
  });
});
