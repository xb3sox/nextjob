import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";

import { logger } from "@workspace/shared/logger";

import { getApiBaseUrl } from "~/config/app";

import "./messaging/api-fetch";
import "./messaging/content-strings";
import "./messaging/hello";

const AUTOPILOT_ALARM_NAME = "nextjob-autopilot-tick";
const AUTOPILOT_PERIOD_MINUTES = 240;

const runAutopilotTick = async (): Promise<void> => {
  try {
    const response = await fetch(
      `${getApiBaseUrl()}/api/nextjob/autopilot/tick`,
      {
        method: "POST",
        credentials: "include",
      },
    );
    logger.info(`NextJob autopilot tick completed: ${response.status}`);
  } catch (e) {
    logger.warn("NextJob autopilot tick failed", e);
  }
};

const main = () => {
  logger.info(
    "Background service worker is running! Edit `src/app/background` and save to reload.",
  );

  // Tick ONLY from the alarm: MV3 workers wake on every event, so a
  // startup tick would hit the API far more often than the 240min period.
  void browser.alarms
    .create(AUTOPILOT_ALARM_NAME, { periodInMinutes: AUTOPILOT_PERIOD_MINUTES })
    .catch((e: unknown) => {
      logger.warn("Failed to schedule NextJob autopilot alarm", e);
    });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === AUTOPILOT_ALARM_NAME) {
      void runAutopilotTick();
    }
  });
};

export default defineBackground(main);
