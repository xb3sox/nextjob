import { afterEach, describe, expect, it, vi } from "vitest";

import { MemberRole, UserRole } from "../../types";
import {
  generateName,
  getAllRolesAtOrAbove,
  getAllRolesAtOrBelow,
  getUrl,
  hasAdminPermission,
  toMemberRole,
} from "../utils";

import type { User } from "../../types";

const BASE_URL = "http://localhost:3000";

describe("getUrl", () => {
  it("should use trusted x-url header if present", () => {
    const request = new Request(BASE_URL, {
      headers: { "x-url": "http://localhost:3000/path" },
    });
    const url = getUrl({ request });
    expect(url.toString()).toBe("http://localhost:3000/path");
  });

  it("should merge params from passed url into x-url", () => {
    const request = new Request(BASE_URL, {
      headers: { "x-url": "http://localhost:3000?foo=bar" },
    });
    const url = getUrl({
      request,
      url: "https://ignored.com?baz=qux&foo=new",
    });
    expect(url.searchParams.get("foo")).toBe("bar");
    expect(url.searchParams.get("baz")).toBe("qux");
    expect(url.origin).toBe("http://localhost:3000");
  });

  it("should ignore untrusted x-url and fall back to request url", () => {
    const request = new Request(BASE_URL, {
      headers: { "x-url": "https://evil.com/phish" },
    });
    const url = getUrl({ request });
    expect(url.origin).toBe(BASE_URL);
    expect(url.hostname).toBe("localhost");
  });

  it("should use expo-origin header if present (mobile)", () => {
    const request = new Request(BASE_URL, {
      headers: { "expo-origin": "exp://192.168.1.1:8081" },
    });
    const url = getUrl({ request });
    expect(url.toString()).toBe("exp://192.168.1.1:8081");
  });

  it("should replace params from passed url into expo-origin", () => {
    const request = new Request(BASE_URL, {
      headers: { "expo-origin": "exp://host" },
    });
    const url = getUrl({
      request,
      url: "https://ignored.com?foo=bar",
    });
    expect(url.searchParams.get("foo")).toBe("bar");
    expect(url.protocol).toBe("exp:");
    expect(url.host).toBe("host");
  });

  it("should ignore untrusted expo-origin and fall back to provided url", () => {
    const request = new Request(BASE_URL, {
      headers: { "expo-origin": "evil://phish" },
    });
    const url = getUrl({
      request,
      url: "http://localhost:3000/api/auth/magic-link/verify?token=abc",
    });
    expect(url.toString()).toBe(
      "http://localhost:3000/api/auth/magic-link/verify?token=abc",
    );
  });

  it("should use nextjob scheme from x-url", () => {
    const request = new Request(BASE_URL, {
      headers: { "x-url": "nextjob://setup/auth/join" },
    });
    const url = getUrl({ request });
    expect(url.toString()).toBe("nextjob://setup/auth/join");
  });

  it("should fallback to request url for web", () => {
    const request = new Request("https://web.com/current");
    const url = getUrl({ request });
    expect(url.toString()).toBe("https://web.com/current");
  });

  it("should use provided url for web if no headers", () => {
    const request = new Request("https://web.com");
    const url = getUrl({ request, url: "https://target.com/page" });
    expect(url.toString()).toBe("https://target.com/page");
  });

  it("should append type param if provided", () => {
    const request = new Request("https://web.com");
    const url = getUrl({ request, type: "invite" });
    expect(url.searchParams.get("type")).toBe("invite");
  });
});

describe("chrome-extension origin pinning", () => {
  afterEach(() => {
    delete process.env.EXTENSION_ID;
    vi.resetModules();
  });

  it("trusts the pinned extension id when EXTENSION_ID is set", async () => {
    process.env.EXTENSION_ID = "pinned-extension-id";
    vi.resetModules();
    const { getUrl: pinnedGetUrl } = await import("../utils");

    const request = new Request(BASE_URL, {
      headers: { "x-url": "chrome-extension://pinned-extension-id/popup" },
    });
    const url = pinnedGetUrl({ request });
    expect(url.toString()).toBe("chrome-extension://pinned-extension-id/popup");
  });

  it("ignores other extension ids when EXTENSION_ID is pinned", async () => {
    process.env.EXTENSION_ID = "pinned-extension-id";
    vi.resetModules();
    const { getUrl: pinnedGetUrl } = await import("../utils");

    const request = new Request(BASE_URL, {
      headers: { "x-url": "chrome-extension://malicious-extension/popup" },
    });
    const url = pinnedGetUrl({ request });
    expect(url.origin).toBe(BASE_URL);
  });

  it("keeps the wildcard in non-production when EXTENSION_ID is unset (dev)", () => {
    delete process.env.EXTENSION_ID;
    const request = new Request(BASE_URL, {
      headers: { "x-url": "chrome-extension://any-unpacked-extension/popup" },
    });
    const url = getUrl({ request });
    expect(url.toString()).toBe(
      "chrome-extension://any-unpacked-extension/popup",
    );
  });
});

describe("generateName", () => {
  it("should generate name from email", () => {
    expect(generateName("john.doe@example.com")).toBe("john.doe");
  });

  it.each([[undefined, null, "john.doe@example.com"]])(
    "should fallback to Anonymous if email is empty",
    (email) => {
      expect(generateName(email)).toBe("Anonymous");
    },
  );
});

describe("getAllRolesAtOrBelow", () => {
  it.each([
    [MemberRole.OWNER, [MemberRole.MEMBER, MemberRole.ADMIN, MemberRole.OWNER]],
    [MemberRole.MEMBER, [MemberRole.MEMBER]],
  ])("should return correct roles for %s", (inputRole, expectedRoles) => {
    const roles = getAllRolesAtOrBelow(inputRole);
    expect(roles).toEqual(expectedRoles);
  });
});

describe("getAllRolesAtOrAbove", () => {
  it.each([
    [MemberRole.OWNER, [MemberRole.OWNER]],
    [
      MemberRole.MEMBER,
      [MemberRole.MEMBER, MemberRole.ADMIN, MemberRole.OWNER],
    ],
  ])("should return correct roles for %s", (inputRole, expectedRoles) => {
    const roles = getAllRolesAtOrAbove(inputRole);
    expect(roles).toEqual(expectedRoles);
  });
});

describe("hasAdminPermission", () => {
  it("should return true if user has ADMIN role", () => {
    const user = { role: UserRole.ADMIN } as User;
    expect(hasAdminPermission(user)).toBe(true);
  });

  it("should return true if user has multiple roles including ADMIN", () => {
    const user = { role: `${UserRole.USER},${UserRole.ADMIN}` } as User;
    expect(hasAdminPermission(user)).toBe(true);
  });

  it("should return false if user does not have ADMIN role", () => {
    const user = { role: UserRole.USER } as User;
    expect(hasAdminPermission(user)).toBe(false);
  });

  it("should return false if user is missing role", () => {
    const user = {} as User;
    expect(hasAdminPermission(user)).toBe(false);
  });
});

describe("toMemberRole", () => {
  it.each([[MemberRole.MEMBER], [MemberRole.ADMIN], [MemberRole.OWNER]])(
    "should return same role if valid (%s)",
    (role) => {
      expect(toMemberRole(role)).toBe(role);
    },
  );

  it.each([[undefined], [123], [{}], [null]])(
    "should default to MEMBER if unknown input is provided",
    (input) => {
      expect(toMemberRole(input)).toBe(MemberRole.MEMBER);
    },
  );
});
