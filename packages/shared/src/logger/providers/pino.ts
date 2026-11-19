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
export const createPinoLogger = (
  destination?: pino.DestinationStream,
): Logger => {
  const options: pino.LoggerOptions = {
    browser: { asObject: true },
    level:
      process.env.LOG_LEVEL ??
      (process.env.NODE_ENV === "production" ? "info" : "debug"),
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
