import { beforeEach, describe, expect, it } from "vitest";

import {
  registerPushDevicePayloadSchema,
  updateNotificationPreferencesPayloadSchema,
} from "../../../schema/nextjob";
import {
  digestPushText,
  effectiveNotificationLocale,
  effectiveNotificationZone,
  formatHmInZone,
  isWithinQuietHours,
} from "../digest-service";
import {
  registerPushDevice,
  updateNotificationPreferences,
} from "../network-service";
import { getUserStore, resetStoreForTesting } from "../store";

// 2026-01-15 20:30 UTC: 00:30 next day in Dubai, 15:30 in New York.
const WINTER = new Date("2026-01-15T20:30:00Z");
// 2026-07-15 20:30 UTC: New York is on daylight time (16:30).
const SUMMER = new Date("2026-07-15T20:30:00Z");

describe("quiet hours in the candidate's time zone", () => {
  it("reads the wall clock in the candidate's zone", () => {
    expect(formatHmInZone(WINTER, "Asia/Dubai")).toBe("00:30");
    expect(formatHmInZone(WINTER, "America/New_York")).toBe("15:30");
    expect(formatHmInZone(SUMMER, "America/New_York")).toBe("16:30");
  });

  it("uses UTC when the zone is missing or unknown", () => {
    expect(formatHmInZone(WINTER, null)).toBe("20:30");
    expect(formatHmInZone(WINTER, "Mars/Olympus_Mons")).toBe("20:30");
  });

  it("keeps a Dubai candidate's night quiet that UTC would not", () => {
    // 22:00 to 07:00 quiet hours: 20:30 UTC is outside them, but it is
    // 00:30 in Dubai, inside them.
    expect(
      isWithinQuietHours(formatHmInZone(WINTER, null), "22:00", "07:00"),
    ).toBe(false);
    expect(
      isWithinQuietHours(
        formatHmInZone(WINTER, "Asia/Dubai"),
        "22:00",
        "07:00",
      ),
    ).toBe(true);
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

describe("notification preferences", () => {
  beforeEach(() => {
    resetStoreForTesting();
  });

  it("stores the time zone and language the candidate's device reports", () => {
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

  it.each([["Mars/Olympus_Mons"], ["x".repeat(65)]])(
    "rejects the time zone %j",
    (timeZone) => {
      expect(
        updateNotificationPreferencesPayloadSchema.safeParse({ timeZone })
          .success,
      ).toBe(false);
    },
  );

  it("takes the zone and language of the device the digest goes to", () => {
    registerPushDevice(
      "device-user",
      registerPushDevicePayloadSchema.parse({
        expoToken: "ExponentPushToken[device-user-1]",
        platform: "ios",
        timeZone: "Europe/Madrid",
        locale: "es",
      }),
    );
    const state = getUserStore("device-user").notificationState;
    expect(state.deviceTimeZone).toBe("Europe/Madrid");
    expect(state.deviceLocale).toBe("es");
    // Not a choice the candidate made: settings stay unset.
    expect(state.timeZone).toBeNull();
    expect(effectiveNotificationZone(state)).toBe("Europe/Madrid");
    expect(effectiveNotificationLocale(state)).toBe("es");
  });

  it("never lets a device override what the candidate chose in settings", () => {
    updateNotificationPreferences(
      "explicit-user",
      updateNotificationPreferencesPayloadSchema.parse({
        timeZone: "Asia/Dubai",
        locale: "ar",
      }),
    );
    for (const [token, timeZone, locale] of [
      ["ExponentPushToken[explicit-1]", "America/New_York", "en"],
      ["ExponentPushToken[explicit-2]", "Europe/Madrid", "es"],
    ] as const) {
      registerPushDevice(
        "explicit-user",
        registerPushDevicePayloadSchema.parse({
          expoToken: token,
          timeZone,
          locale,
        }),
      );
    }
    const state = getUserStore("explicit-user").notificationState;
    expect(effectiveNotificationZone(state)).toBe("Asia/Dubai");
    expect(effectiveNotificationLocale(state)).toBe("ar");
  });

  it("uses UTC and English when neither settings nor a device said", () => {
    const state = getUserStore("silent-user").notificationState;
    expect(effectiveNotificationZone(state)).toBeNull();
    expect(effectiveNotificationLocale(state)).toBeNull();
    expect(formatHmInZone(WINTER, effectiveNotificationZone(state))).toBe(
      "20:30",
    );
  });

  it("rejects a language notifications are not written in", () => {
    expect(
      updateNotificationPreferencesPayloadSchema.safeParse({ locale: "fr" })
        .success,
    ).toBe(false);
  });
});
