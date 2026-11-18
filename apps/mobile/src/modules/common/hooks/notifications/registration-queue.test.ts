import { describe, expect, it, vi } from "vitest";

import { createRegistrationQueue } from "./registration-queue";

import type { DeviceReport } from "./registration-queue";

const NEW_YORK: DeviceReport = { timeZone: "America/New_York", locale: "en" };
const DUBAI: DeviceReport = { timeZone: "Asia/Dubai", locale: "ar" };

describe("push registration queue", () => {
  it("lands the newest report last even when the first request is slow", async () => {
    const server: DeviceReport[] = [];
    let releaseFirst: (() => void) | undefined;
    const firstHeld = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const send = vi.fn<
      (token: string, report: DeviceReport) => Promise<boolean>
    >(async (_token, report) => {
      if (server.length === 0) await firstHeld;
      server.push(report);
      return true;
    });
    const queue = createRegistrationQueue(send);

    const first = queue.schedule("token", NEW_YORK);
    const second = queue.schedule("token", DUBAI);
    releaseFirst?.();
    await Promise.all([first, second]);

    expect(server.at(-1)).toEqual(DUBAI);
  });

  it("does not send a report the server already acknowledged", async () => {
    const send = vi.fn<
      (token: string, report: DeviceReport) => Promise<boolean>
    >(async () => true);
    const queue = createRegistrationQueue(send);

    await queue.schedule("token", DUBAI);
    await queue.schedule("token", DUBAI);

    expect(send).toHaveBeenCalledOnce();
  });

  it("sends again after a failed attempt", async () => {
    const send = vi
      .fn<(token: string, report: DeviceReport) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    const queue = createRegistrationQueue(send);

    await queue.schedule("token", DUBAI);
    await queue.schedule("token", DUBAI);

    expect(send).toHaveBeenCalledTimes(2);
  });

  it("keeps tokens independent", async () => {
    const send = vi.fn<
      (token: string, report: DeviceReport) => Promise<boolean>
    >(async () => true);
    const queue = createRegistrationQueue(send);

    await Promise.all([
      queue.schedule("phone-1", NEW_YORK),
      queue.schedule("phone-2", DUBAI),
    ]);

    expect(send.mock.calls).toEqual([
      ["phone-1", NEW_YORK],
      ["phone-2", DUBAI],
    ]);
  });
});
