import { Writable } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createPinoLogger, resolveLogLevel } from "./pino";

/** A logger writing JSON lines into an array, one parsed object each. */
const capture = () => {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      for (const line of chunk.toString().split("\n").filter(Boolean)) {
        lines.push(JSON.parse(line) as Record<string, unknown>);
      }
      done();
    },
  });
  return { lines, logger: createPinoLogger(stream) };
};

describe("pino logger adapter", () => {
  it("keeps the context of logger.x(message, context)", () => {
    const { lines, logger } = capture();
    logger.error("Digest email failed", { userId: "u1", stage: "send" });
    expect(lines[0]).toMatchObject({
      msg: "Digest email failed",
      userId: "u1",
      stage: "send",
      level: 50,
    });
  });

  it("serializes an error given after a message", () => {
    const { lines, logger } = capture();
    logger.warn("Could not load", new Error("boom"));
    expect(lines[0]).toMatchObject({
      msg: "Could not load",
      error: { type: "Error", message: "boom" },
    });
  });

  it("serializes an error given first, with or without a message", () => {
    const { lines, logger } = capture();
    logger.error(new TypeError("bad input"), "Validation failed");
    logger.error(new Error("alone"));
    expect(lines[0]).toMatchObject({
      msg: "Validation failed",
      error: { type: "TypeError", message: "bad input" },
    });
    expect(lines[1]).toMatchObject({ error: { message: "alone" } });
  });

  it("serializes an error nested in the context", () => {
    const { lines, logger } = capture();
    logger.error("Push failed", { userId: "u2", error: new Error("timeout") });
    expect(lines[0]).toMatchObject({
      userId: "u2",
      error: { type: "Error", message: "timeout" },
    });
  });

  it("keeps printf-style values", () => {
    const { lines, logger } = capture();
    logger.info("Sent %d of %d", 2, 3);
    expect(lines[0]).toMatchObject({ msg: "Sent 2 of 3" });
  });
});

describe("log level", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    [undefined, "production", "info"],
    [undefined, "development", "debug"],
    ["warn", "production", "warn"],
    [" Info ", "production", "info"],
  ])("LOG_LEVEL %j in %s logs at %s", (configured, nodeEnv, expected) => {
    expect(resolveLogLevel(configured, nodeEnv)).toBe(expected);
  });

  it.each([["verbose"], [""], ["   "]])(
    "falls back with one warning for %j instead of failing",
    (configured) => {
      const warn = vi
        .spyOn(console, "warn")
        .mockImplementation(() => undefined);
      expect(resolveLogLevel(configured, "production")).toBe("info");
      expect(warn).toHaveBeenCalledOnce();
    },
  );

  it("falls back with a warning instead of failing on an unknown level", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(resolveLogLevel("verbose", "production")).toBe("info");
    expect(warn).toHaveBeenCalledOnce();
  });
});
