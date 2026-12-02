import { describe, expect, it } from "vitest";

import { getPrepareApplicationFailure } from "~/modules/nextjob/prepare-application";

const response = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

describe("getPrepareApplicationFailure", () => {
  it("identifies the verified-facts refusal", async () => {
    await expect(
      getPrepareApplicationFailure(
        response(422, { code: "error.verifiedFactsRequired" }),
      ),
    ).resolves.toEqual({ kind: "verifiedFactsRequired" });
  });

  it("keeps other 422 responses generic", async () => {
    await expect(
      getPrepareApplicationFailure(response(422, { code: "error.invalid" })),
    ).resolves.toEqual({ kind: "unexpected" });
  });

  it("uses the server's remaining quota even when it is zero", async () => {
    await expect(
      getPrepareApplicationFailure(response(402, { remaining: 0 })),
    ).resolves.toEqual({ kind: "quota", remaining: 0 });
  });

  it("does not invent remaining usage for a 402 without quota data", async () => {
    await expect(
      getPrepareApplicationFailure(new Response("no data", { status: 402 })),
    ).resolves.toEqual({ kind: "quota", remaining: null });
  });
});
