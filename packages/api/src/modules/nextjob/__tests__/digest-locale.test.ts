import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  registerPushDevicePayloadSchema,
  updateNotificationPreferencesPayloadSchema,
} from "../../../schema/nextjob";
import {
  devicesOutsideQuietHours,
  digestWindowStartMs,
  isDigestDue,
  digestPushText,
  formatHmInZone,
  isWithinQuietHours,
  runDailyDigest,
  sendDevicePush,
} from "../digest-service";
import {
  registerPushDevice,
  updateNotificationPreferences,
} from "../network-service";
import { updateCandidateConsent } from "../privacy-service";
import {
  getGlobalJobCatalog,
  getUserStore,
  resetStoreForTesting,
} from "../store";

import type { DigestDevice } from "../digest-service";

// 2026-01-15 20:30 UTC: 00:30 next day in Dubai, 15:30 in New York.
const WINTER = new Date("2026-01-15T20:30:00Z");
// 2026-07-15 20:30 UTC: New York is on daylight time (16:30).
const SUMMER = new Date("2026-07-15T20:30:00Z");

const QUIET = { quietHoursStart: "22:00", quietHoursEnd: "07:00" };

const DUBAI_AR: DigestDevice = {
  token: "ExponentPushToken[dubai]",
  timeZone: "Asia/Dubai",
  locale: "ar",
  lastDigestSentAt: null,
};
const NEW_YORK_EN: DigestDevice = {
  token: "ExponentPushToken[new-york]",
  timeZone: "America/New_York",
  locale: "en",
  lastDigestSentAt: null,
};

describe("quiet hours in the device's time zone", () => {
  it("reads the wall clock in a zone", () => {
    expect(formatHmInZone(WINTER, "Asia/Dubai")).toBe("00:30");
    expect(formatHmInZone(WINTER, "America/New_York")).toBe("15:30");
    expect(formatHmInZone(SUMMER, "America/New_York")).toBe("16:30");
  });

  it("uses UTC when the zone is missing or unknown", () => {
    expect(formatHmInZone(WINTER, null)).toBe("20:30");
    expect(formatHmInZone(WINTER, "Mars/Olympus_Mons")).toBe("20:30");
    expect(
      isWithinQuietHours(formatHmInZone(WINTER, null), "22:00", "07:00"),
    ).toBe(false);
  });

  it("judges each phone on its own clock", () => {
    // 00:30 in Dubai is quiet; 15:30 in New York is not.
    expect(
      devicesOutsideQuietHours(
        [DUBAI_AR, NEW_YORK_EN],
        { timeZone: null, locale: null, ...QUIET },
        WINTER,
      ),
    ).toEqual([NEW_YORK_EN]);
  });

  it("applies the zone chosen in settings to every phone", () => {
    expect(
      devicesOutsideQuietHours(
        [DUBAI_AR, NEW_YORK_EN],
        { timeZone: "Asia/Dubai", locale: null, ...QUIET },
        WINTER,
      ),
    ).toEqual([]);
  });
});

describe("one digest a day from an hourly job", () => {
  const HOUR = 60 * 60 * 1000;
  const now = WINTER.getTime();

  it("is due when none was ever sent", () => {
    expect(isDigestDue(null, now)).toBe(true);
  });

  it("is not due again within the same day", () => {
    expect(isDigestDue(new Date(now - 1 * HOUR).toISOString(), now)).toBe(
      false,
    );
    expect(isDigestDue(new Date(now - 19 * HOUR).toISOString(), now)).toBe(
      false,
    );
  });

  it("is due the next day, even when the run starts a little earlier", () => {
    expect(isDigestDue(new Date(now - 23 * HOUR).toISOString(), now)).toBe(
      true,
    );
  });

  it("is due when the stored time is unreadable", () => {
    expect(isDigestDue("not a date", now)).toBe(true);
  });

  it("reaches each zone in its daytime at some hour of the day", () => {
    // Every phone has an hour outside 22:00-07:00, whatever its zone.
    for (const timeZone of [
      "America/Los_Angeles",
      "Asia/Tokyo",
      "Asia/Dubai",
      "Pacific/Auckland",
    ]) {
      const device = {
        token: timeZone,
        timeZone,
        locale: null,
        lastDigestSentAt: null,
      };
      const awakeHours = Array.from({ length: 24 }, (_, hour) =>
        devicesOutsideQuietHours(
          [device],
          { timeZone: null, locale: null, ...QUIET },
          new Date(now + hour * HOUR),
        ),
      ).filter((devices) => devices.length > 0);
      expect(awakeHours.length).toBeGreaterThan(0);
    }
  });
});

describe("new-match window", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const now = WINTER.getTime();

  it("looks back one day for the first digest", () => {
    expect(digestWindowStartMs(null, now)).toBe(now - DAY);
  });

  it("starts at the last delivered digest, so undelivered matches come back", () => {
    // A run three days ago delivered nothing and released its claim: the
    // last delivery is four days back, and the window still covers it.
    const lastDelivered = new Date(now - 4 * DAY).toISOString();
    expect(digestWindowStartMs(lastDelivered, now)).toBe(now - 4 * DAY);
  });

  it("never reaches back more than two weeks", () => {
    const longAgo = new Date(now - 60 * DAY).toISOString();
    expect(digestWindowStartMs(longAgo, now)).toBe(now - 14 * DAY);
  });
});

describe("digest push copy", () => {
  const digest = { newMatches: [1, 2, 3], followUpsDue: [1] };

  it.each([
    [
      "en",
      "New matches on NextJob",
      "New strong matches: 3 · Follow-ups due: 1",
    ],
    [
      "ar",
      "مطابقات جديدة على NextJob",
      "مطابقات قوية جديدة: 3 · متابعات مستحقة: 1",
    ],
    [
      "es",
      "Nuevas coincidencias en NextJob",
      "Coincidencias fuertes nuevas: 3 · Seguimientos pendientes: 1",
    ],
  ] as const)("writes the %s push", (locale, title, body) => {
    expect(digestPushText(locale, digest)).toEqual({ title, body });
  });

  it("falls back to English", () => {
    expect(digestPushText(null, digest).title).toBe("New matches on NextJob");
  });
});

type FetchReply = () => Promise<Response>;

/** Replaces fetch; records each push message and answers with `reply`. */
const stubPushApi = (
  sent: { to: string; title: string }[],
  reply?: FetchReply,
) =>
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (_url, init) => {
      const messages = JSON.parse(
        typeof init?.body === "string" ? init.body : "[]",
      ) as { to: string; title: string }[];
      sent.push(...messages.map(({ to, title }) => ({ to, title })));
      return reply
        ? reply()
        : Response.json({ data: messages.map(() => ({ status: "ok" })) });
    }),
  );

const digest = { newMatches: [1], followUpsDue: [] };

describe("sending one phone its digest", () => {
  const sent: { to: string; title: string }[] = [];

  beforeEach(() => {
    sent.length = 0;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("writes it in that phone's language, or the settings language", async () => {
    stubPushApi(sent);
    await sendDevicePush(DUBAI_AR, null, digest);
    await sendDevicePush(NEW_YORK_EN, null, digest);
    await sendDevicePush(DUBAI_AR, "es", digest);
    expect(sent).toEqual([
      { to: DUBAI_AR.token, title: "مطابقات جديدة على NextJob" },
      { to: NEW_YORK_EN.token, title: "New matches on NextJob" },
      { to: DUBAI_AR.token, title: "Nuevas coincidencias en NextJob" },
    ]);
  });

  it.each([
    [
      "an ok ticket",
      () => Promise.resolve(Response.json({ data: [{ status: "ok" }] })),
      { delivered: 1, rejected: 0, unknown: 0 },
    ],
    [
      "an error ticket",
      () => Promise.resolve(Response.json({ data: [{ status: "error" }] })),
      { delivered: 0, rejected: 1, unknown: 0 },
    ],
    [
      "a refused request",
      () => Promise.resolve(new Response("bad", { status: 400 })),
      { delivered: 0, rejected: 1, unknown: 0 },
    ],
    [
      "rate limiting",
      () => Promise.resolve(new Response("slow down", { status: 429 })),
      { delivered: 0, rejected: 1, unknown: 0 },
    ],
    ...[500, 502, 503, 504].map(
      (status) =>
        [
          `a server error ${status}`,
          () => Promise.resolve(new Response("error", { status })),
          { delivered: 0, rejected: 0, unknown: 1 },
        ] as const,
    ),
    [
      "an accepted request with an unreadable reply",
      () => Promise.resolve(new Response("<html>", { status: 200 })),
      { delivered: 0, rejected: 0, unknown: 1 },
    ],
    [
      "a connection that never opened",
      () =>
        Promise.reject(
          new TypeError("fetch failed", { cause: { code: "ECONNREFUSED" } }),
        ),
      { delivered: 0, rejected: 1, unknown: 0 },
    ],
    [
      "a connection lost mid-request",
      () =>
        Promise.reject(
          new TypeError("fetch failed", { cause: { code: "ECONNRESET" } }),
        ),
      { delivered: 0, rejected: 0, unknown: 1 },
    ],
  ] as const)("counts %s", async (_case, reply, expected) => {
    stubPushApi(sent, reply);
    expect(await sendDevicePush(DUBAI_AR, null, digest)).toEqual({
      ...expected,
      total: 1,
    });
  });
});

describe("hourly runs across phones in different zones", () => {
  const sent: { to: string; title: string }[] = [];
  const USER = "two-zones";
  const HOUR = 60 * 60 * 1000;
  const LOS_ANGELES = "ExponentPushToken[los-angeles]";
  const DUBAI = "ExponentPushToken[dubai]";

  beforeEach(async () => {
    resetStoreForTesting();
    sent.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(WINTER);
    await updateCandidateConsent(USER, { dataProcessingConsent: true });
    const store = getUserStore(USER);
    const job = getGlobalJobCatalog()[0]!;
    // A follow-up that is due gives the digest content.
    store.applications.push({
      id: "app-follow-up",
      userId: USER,
      jobId: job.id,
      tailoredDocumentId: null,
      company: job.company,
      roleTitle: job.title,
      sourceUrl: job.sourceUrl,
      uiStatus: "Confirmed",
      internalState: "SUBMITTED_VERIFIED",
      approvedPayloadHash: null,
      approvedAt: null,
      approvedByUserId: null,
      submittedAt: new Date(WINTER.getTime() - 6 * 24 * HOUR).toISOString(),
      uncertaintyReason: null,
      followUpDueAt: new Date(WINTER.getTime() - HOUR).toISOString(),
      interviewScheduledAt: null,
      offerDetails: null,
      notes: null,
      receipt: null,
      events: [],
      updatedAt: WINTER.toISOString(),
    });
    for (const [token, timeZone] of [
      [LOS_ANGELES, "America/Los_Angeles"],
      [DUBAI, "Asia/Dubai"],
    ] as const) {
      registerPushDevice(
        USER,
        registerPushDevicePayloadSchema.parse({ expoToken: token, timeZone }),
      );
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("gives each phone its own digest in its own daytime", async () => {
    stubPushApi(sent);
    // 20:30 UTC: 12:30 in Los Angeles, 00:30 in Dubai.
    await runDailyDigest();
    expect(sent.map(({ to }) => to)).toEqual([LOS_ANGELES]);

    // 10 hours later: 22:30 in Los Angeles (quiet), 10:30 in Dubai. The
    // phone that already had one does not stop the other.
    vi.setSystemTime(new Date(WINTER.getTime() + 10 * HOUR));
    await runDailyDigest();
    expect(sent.map(({ to }) => to)).toEqual([LOS_ANGELES, DUBAI]);

    // Later the same day: both had theirs.
    vi.setSystemTime(new Date(WINTER.getTime() + 12 * HOUR));
    await runDailyDigest();
    expect(sent).toHaveLength(2);
  });

  it.each([500, 503, 504])(
    "does not send again after a %i, whose outcome is unknown",
    async (status) => {
      stubPushApi(sent, () =>
        Promise.resolve(new Response("error", { status })),
      );
      await runDailyDigest();
      vi.setSystemTime(new Date(WINTER.getTime() + HOUR));
      await runDailyDigest();
      expect(sent.map(({ to }) => to)).toEqual([LOS_ANGELES]);
    },
  );

  it("tries again after a push that was refused", async () => {
    stubPushApi(sent, () =>
      Promise.resolve(new Response("bad", { status: 400 })),
    );
    await runDailyDigest();
    vi.setSystemTime(new Date(WINTER.getTime() + HOUR));
    await runDailyDigest();
    expect(sent.map(({ to }) => to)).toEqual([LOS_ANGELES, LOS_ANGELES]);
  });
});

const registerSwitcher = (timeZone: string, locale: "en" | "ar") =>
  registerPushDevice(
    "switcher",
    registerPushDevicePayloadSchema.parse({
      expoToken: "ExponentPushToken[switcher]",
      timeZone,
      locale,
    }),
  );

describe("notification preferences and devices", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("keeps the digest email off until the candidate turns it on", () => {
    expect(getUserStore("email-user").notificationState.emailEnabled).toBe(
      false,
    );
    updateNotificationPreferences(
      "email-user",
      updateNotificationPreferencesPayloadSchema.parse({ emailEnabled: true }),
    );
    expect(getUserStore("email-user").notificationState).toMatchObject({
      emailEnabled: true,
      pushEnabled: true,
    });
  });

  it("stores the zone and language chosen in settings", () => {
    updateNotificationPreferences(
      "prefs-user",
      updateNotificationPreferencesPayloadSchema.parse({
        timeZone: "Asia/Dubai",
        locale: "ar",
      }),
    );
    const state = getUserStore("prefs-user").notificationState;
    expect(state.timeZone).toBe("Asia/Dubai");
    expect(state.locale).toBe("ar");
  });

  it("keeps what each phone reports on that phone, never in settings", () => {
    updateNotificationPreferences(
      "two-phones",
      updateNotificationPreferencesPayloadSchema.parse({ locale: "ar" }),
    );
    for (const [token, timeZone, locale] of [
      ["ExponentPushToken[phone-1]", "America/New_York", "en"],
      ["ExponentPushToken[phone-2]", "Europe/Madrid", "es"],
    ] as const) {
      registerPushDevice(
        "two-phones",
        registerPushDevicePayloadSchema.parse({
          expoToken: token,
          timeZone,
          locale,
        }),
      );
    }
    const store = getUserStore("two-phones");
    expect(store.notificationState.timeZone).toBeNull();
    expect(store.notificationState.locale).toBe("ar");
    expect(
      store.pushDevices.map(({ timeZone, locale }) => [timeZone, locale]),
    ).toEqual([
      ["America/New_York", "en"],
      ["Europe/Madrid", "es"],
    ]);
  });

  it("updates a phone when it reports a new zone or language", () => {
    registerSwitcher("America/New_York", "en");
    registerSwitcher("Asia/Dubai", "ar");
    expect(getUserStore("switcher").pushDevices).toMatchObject([
      { timeZone: "Asia/Dubai", locale: "ar" },
    ]);
  });

  it.each([["Mars/Olympus_Mons"], ["x".repeat(65)]])(
    "rejects the time zone %j",
    (timeZone) => {
      expect(
        updateNotificationPreferencesPayloadSchema.safeParse({ timeZone })
          .success,
      ).toBe(false);
      expect(
        registerPushDevicePayloadSchema.safeParse({
          expoToken: "ExponentPushToken[x]",
          timeZone,
        }).success,
      ).toBe(false);
    },
  );

  it("rejects a language notifications are not written in", () => {
    expect(
      updateNotificationPreferencesPayloadSchema.safeParse({ locale: "fr" })
        .success,
    ).toBe(false);
  });
});
