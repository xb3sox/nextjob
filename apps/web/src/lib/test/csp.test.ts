import { describe, expect, it } from "vitest";

import {
  buildContentSecurityPolicy,
  configuredServiceOrigins,
  contentSecurityPolicyHeaderName,
  createNonce,
  isDynamicRoute,
  isLocalHttpRequest,
  originsFromUrls,
} from "../csp";

const LOCALES = ["en", "es", "ar"] as const;

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((item) => item.startsWith(`${name} `))
    ?.slice(name.length + 1)
    .split(" ") ?? [];

describe("content security policy", () => {
  it("allows only nonce-bearing scripts in the dynamic areas", () => {
    const policy = buildContentSecurityPolicy({
      nonce: "abc123",
      isDevelopment: false,
    });
    const scripts = directive(policy, "script-src");

    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it("keeps prerendered pages working without a nonce", () => {
    const policy = buildContentSecurityPolicy({ isDevelopment: false });
    const scripts = directive(policy, "script-src");

    expect(scripts).toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'strict-dynamic'");
    expect(scripts.some((source) => source.startsWith("'nonce-"))).toBe(false);
  });

  it("locks down framing, plugins, base URI and form targets", () => {
    const policy = buildContentSecurityPolicy({ isDevelopment: false });

    expect(directive(policy, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(policy, "object-src")).toEqual(["'none'"]);
    expect(directive(policy, "base-uri")).toEqual(["'self'"]);
    expect(directive(policy, "form-action")).toEqual(["'self'"]);
    expect(policy).toContain("upgrade-insecure-requests");
  });

  it("adds eval and hot-reload sockets in development only", () => {
    const policy = buildContentSecurityPolicy({
      nonce: "abc123",
      isDevelopment: true,
    });

    expect(directive(policy, "script-src")).toContain("'unsafe-eval'");
    expect(directive(policy, "connect-src")).toContain("ws://localhost:*");
    expect(policy).not.toContain("upgrade-insecure-requests");
  });

  it("does not upgrade requests on a local http production build", () => {
    const policy = buildContentSecurityPolicy({
      isDevelopment: false,
      isLocalHttp: true,
    });

    expect(policy).not.toContain("upgrade-insecure-requests");
  });

  it("treats only opted-in plain http on a loopback host as local", () => {
    for (const url of [
      "http://localhost:3000/ar/dashboard",
      "http://127.0.0.1:3000/",
      "http://[::1]:3000/",
    ]) {
      expect(isLocalHttpRequest(new URL(url), "true")).toBe(true);
    }
    for (const url of [
      "https://localhost:3000/",
      "http://example.com/",
      "http://localhost.example.com/",
    ]) {
      expect(isLocalHttpRequest(new URL(url), "true")).toBe(false);
    }
  });

  it("keeps the upgrade on a loopback listener without the opt-in", () => {
    // A proxy that forwards to a local listener without X-Forwarded-Proto.
    const url = new URL("http://localhost:3000/dashboard");

    for (const optIn of [undefined, "", "false", "1"]) {
      expect(isLocalHttpRequest(url, optIn)).toBe(false);
    }
  });

  it("tells the dynamic areas apart from prerendered pages, with or without a locale", () => {
    for (const path of [
      "/dashboard",
      "/dashboard/jobs",
      "/ar/dashboard/applications",
      "/admin/users",
      "/es/auth/login",
      "/auth/register",
    ]) {
      expect({ path, dynamic: isDynamicRoute(path, LOCALES) }).toEqual({
        path,
        dynamic: true,
      });
    }
    for (const path of [
      "/",
      "/ar",
      "/pricing",
      "/blog/post",
      "/en/legal/terms",
    ]) {
      expect({ path, dynamic: isDynamicRoute(path, LOCALES) }).toEqual({
        path,
        dynamic: false,
      });
    }
  });

  it("creates a different, unguessable-length nonce per call", () => {
    const first = createNonce();
    expect(first).not.toBe(createNonce());
    expect(atob(first)).toHaveLength(16);
  });

  it("allows the services this deployment configured", () => {
    const origins = originsFromUrls([
      "https://analytics.example.org/ingest",
      "https://consent.example.app",
      "https://key@o123.ingest.sentry.io/456",
      "javascript:alert(1)",
      "not a url",
      undefined,
      "",
    ]);
    expect(origins).toEqual([
      "https://analytics.example.org",
      "https://consent.example.app",
      "https://o123.ingest.sentry.io",
    ]);

    const policy = buildContentSecurityPolicy({
      nonce: "abc123",
      isDevelopment: false,
      configuredOrigins: {
        connect: origins,
        script: ["https://analytics.example.org"],
      },
    });
    expect(directive(policy, "connect-src")).toEqual(
      expect.arrayContaining(origins),
    );
    expect(directive(policy, "script-src")).toContain(
      "https://analytics.example.org",
    );
    // Credentials in a DSN never reach the header.
    expect(policy).not.toContain("key@");
  });

  it("allows every configurable provider host, with GrowthBook's default", () => {
    expect(configuredServiceOrigins({})).toEqual({
      connect: ["https://cdn.growthbook.io"],
      script: [],
    });

    const origins = configuredServiceOrigins({
      NEXT_PUBLIC_POSTHOG_HOST: "https://ph.example.org",
      NEXT_PUBLIC_PLAUSIBLE_HOST: "https://plausible.example.org",
      NEXT_PUBLIC_UMAMI_HOST: "https://umami.example.org",
      NEXT_PUBLIC_GROWTHBOOK_API_HOST: "https://flags.example.org",
      NEXT_PUBLIC_C15T_BACKEND_URL: "https://consent.example.app",
      NEXT_PUBLIC_SENTRY_DSN: "https://key@o1.ingest.sentry.io/2",
    });
    expect(origins.script).toEqual([
      "https://ph.example.org",
      "https://plausible.example.org",
      "https://umami.example.org",
    ]);
    expect(origins.connect).toEqual([
      "https://ph.example.org",
      "https://plausible.example.org",
      "https://umami.example.org",
      "https://flags.example.org",
      "https://consent.example.app",
      "https://o1.ingest.sentry.io",
    ]);
    // A self-hosted GrowthBook replaces the default.
    expect(origins.connect).not.toContain("https://cdn.growthbook.io");
  });

  it("can fall back to report-only", () => {
    expect(contentSecurityPolicyHeaderName(false)).toBe(
      "Content-Security-Policy",
    );
    expect(contentSecurityPolicyHeaderName(true)).toBe(
      "Content-Security-Policy-Report-Only",
    );
  });
});
