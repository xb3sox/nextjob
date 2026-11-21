import { describe, expect, it } from "vitest";

import { isRelayablePath } from "./relay-path";

describe("isRelayablePath", () => {
  it("allows the NextJob extension and capture endpoints", () => {
    expect(isRelayablePath("/api/nextjob/extension/autofill-bundle")).toBe(
      true,
    );
    expect(isRelayablePath("/api/nextjob/jobs/capture")).toBe(true);
  });

  it("allows a query string", () => {
    expect(isRelayablePath("/api/nextjob/extension/pause?x=1")).toBe(true);
  });

  it("rejects other API areas", () => {
    expect(isRelayablePath("/api/auth/delete-user")).toBe(false);
    expect(isRelayablePath("/api/admin/users")).toBe(false);
    expect(isRelayablePath("/api/organizations")).toBe(false);
  });

  it("rejects paths outside the API", () => {
    expect(isRelayablePath("/dashboard")).toBe(false);
    expect(isRelayablePath("/")).toBe(false);
  });

  it("rejects dot segments that climb out of the allowed prefix", () => {
    expect(isRelayablePath("/api/nextjob/../auth/delete-user")).toBe(false);
    expect(isRelayablePath("/api/nextjob/%2e%2e/auth/delete-user")).toBe(false);
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(isRelayablePath("https://evil.example/api/nextjob/x")).toBe(false);
    expect(isRelayablePath("//evil.example/api/nextjob/x")).toBe(false);
  });

  it("rejects the bare prefix and lookalike prefixes", () => {
    expect(isRelayablePath("/api/nextjob")).toBe(false);
    expect(isRelayablePath("/api/nextjobs/x")).toBe(false);
  });
});
