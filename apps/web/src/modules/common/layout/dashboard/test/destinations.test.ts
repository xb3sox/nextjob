import { describe, expect, it } from "vitest";

import { buildDestinations } from "../destinations";

import type { Menu } from "../sidebar/types";

const icon = null;

describe("buildDestinations", () => {
  it("lists every page in menu order", () => {
    const menu: Menu = [
      {
        label: "platform",
        items: [
          { title: "today", href: "/dashboard", icon },
          { title: "applications", href: "/dashboard/applications", icon },
        ],
      },
      {
        label: "account",
        items: [{ title: "settings", href: "/dashboard/settings", icon }],
      },
    ];
    expect(buildDestinations(menu).map((item) => item.href)).toEqual([
      "/dashboard",
      "/dashboard/applications",
      "/dashboard/settings",
    ]);
  });

  it("includes nested pages and names their parent", () => {
    const menu: Menu = [
      {
        items: [
          {
            title: "settings",
            href: "/dashboard/settings",
            icon,
            menu: [
              {
                items: [
                  { title: "general", href: "/dashboard/settings", icon },
                  {
                    title: "security",
                    href: "/dashboard/settings/security",
                    icon,
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
    expect(buildDestinations(menu)).toEqual([
      { href: "/dashboard/settings", title: "settings" },
      {
        href: "/dashboard/settings/security",
        title: "security",
        parentTitle: "settings",
      },
    ]);
  });

  it("lists a page once even when a parent and its first child share it", () => {
    const menu: Menu = [
      {
        items: [
          {
            title: "settings",
            href: "/dashboard/settings",
            icon,
            menu: [
              {
                items: [
                  { title: "general", href: "/dashboard/settings", icon },
                ],
              },
            ],
          },
        ],
      },
    ];
    expect(buildDestinations(menu)).toHaveLength(1);
  });
});
