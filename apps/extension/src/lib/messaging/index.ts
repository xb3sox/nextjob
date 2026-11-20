import { defineExtensionMessaging } from "@webext-core/messaging";

export const Message = {
  HELLO: "hello",
  API_FETCH: "api-fetch",
  CONTENT_STRINGS: "content-strings",
} as const;

export type Message = (typeof Message)[keyof typeof Message];

export interface ApiFetchRequest {
  path: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
}

export interface ApiFetchResponse {
  ok: boolean;
  status: number;
  data: unknown;
}

/** The in-page panel's copy, in the extension's language. */
export interface ContentStrings {
  locale: string;
  dir: "rtl" | "ltr";
  strings: Record<string, unknown>;
}

interface Messages {
  [Message.HELLO]: (filename: string) => string;
  [Message.API_FETCH]: (request: ApiFetchRequest) => ApiFetchResponse;
  [Message.CONTENT_STRINGS]: () => ContentStrings;
}

// eslint-disable-next-line @typescript-eslint/unbound-method
export const { onMessage, sendMessage } = defineExtensionMessaging<Messages>();
