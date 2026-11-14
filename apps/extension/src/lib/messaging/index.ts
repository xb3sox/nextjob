import { defineExtensionMessaging } from "@webext-core/messaging";

export const Message = {
  HELLO: "hello",
  API_FETCH: "api-fetch",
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

interface Messages {
  [Message.HELLO]: (filename: string) => string;
  [Message.API_FETCH]: (request: ApiFetchRequest) => ApiFetchResponse;
}

// eslint-disable-next-line @typescript-eslint/unbound-method
export const { onMessage, sendMessage } = defineExtensionMessaging<Messages>();
