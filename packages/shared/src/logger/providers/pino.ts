import pino from "pino";

import type { Logger } from "../types";

type Level = keyof Logger;

/**
 * Structured (JSON) logging with pino, behind the Logger interface the
 * codebase calls as `logger.error("what happened", { context })`.
 *
 * pino's own order is `(object, message)`, and it treats arguments after
 * a message as printf values: called directly, the context object would be
 * dropped. This adapter maps each call shape to pino's:
 * - (message, context object) → (context, message)
 * - (message, error)          → ({ error }, message)
 * - (error, message?)         → ({ error }, message)
 * - (object, message?)        → unchanged
 * - (message, ...values)      → unchanged (printf-style)
 * Errors are serialized (type, message, stack) under `error`.
 */
const LEVELS = new Set([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

/**
 * The level to log at: LOG_LEVEL when it names a pino level (any case,
 * spaces ignored), else info in production and debug elsewhere. pino
 * throws on an unknown level while the logger is built, which would stop
 * every service that imports it, so a typo only falls back, with a warning.
 */
export const resolveLogLevel = (
  configured: string | undefined,
  nodeEnv: string | undefined,
): string => {
  const fallback = nodeEnv === "production" ? "info" : "debug";
  // Not set: the default, silently. Set but blank is a configuration
  // mistake and warns like any other unknown value.
  if (configured === undefined) return fallback;
  const level = configured.trim().toLowerCase();
  if (LEVELS.has(level)) return level;
  console.warn(
    `LOG_LEVEL "${configured}" is not a log level (${[...LEVELS].join(", ")}); using "${fallback}".`,
  );
  return fallback;
};

export const createPinoLogger = (
  destination?: pino.DestinationStream,
): Logger => {
  const options: pino.LoggerOptions = {
    browser: { asObject: true },
    level: resolveLogLevel(process.env.LOG_LEVEL, process.env.NODE_ENV),
    base: { env: process.env.NODE_ENV },
    errorKey: "error",
    serializers: { error: pino.stdSerializers.err },
  };
  const base = destination ? pino(options, destination) : pino(options);

  const at =
    (level: Level) =>
    (first: unknown, ...rest: unknown[]): void => {
      if (typeof first === "string") {
        const [context, ...more] = rest;
        if (context instanceof Error) {
          base[level]({ error: context }, first, ...more);
          return;
        }
        if (context !== null && typeof context === "object") {
          base[level](context, first, ...more);
          return;
        }
        // printf-style values; the empty object selects pino's
        // (object, message, ...values) overload and merges nothing.
        base[level]({}, first, ...rest);
        return;
      }
      const [message, ...more] = rest;
      const text = typeof message === "string" ? message : undefined;
      if (first instanceof Error) {
        base[level]({ error: first }, text, ...more);
        return;
      }
      base[level](
        first !== null && typeof first === "object" ? first : { value: first },
        text,
        ...more,
      );
    };

  return {
    info: at("info"),
    error: at("error"),
    warn: at("warn"),
    debug: at("debug"),
  };
};

export const logger: Logger = createPinoLogger();
