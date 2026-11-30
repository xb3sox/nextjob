"use client";

import React, { type FC, useEffect, useRef } from "react";

import { isKey, useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Icons } from "@workspace/ui-web/icons";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@workspace/ui-web/sidebar";
import { SidebarMenu } from "@workspace/ui-web/sidebar";
import {
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@workspace/ui-web/sidebar";
import { Sidebar } from "@workspace/ui-web/sidebar";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";
import { UserNavigation } from "~/modules/user/user-navigation";

import { useMenu } from "./use-menu";

import type { Menu, SidebarCounts } from "./types";
import type { User } from "@workspace/auth";

interface DashboardSidebarProps {
  readonly header?: React.ReactNode;
  readonly user: User;
  readonly menu: Menu;
  readonly counts?: SidebarCounts;
}

export const DashboardSidebar: FC<DashboardSidebarProps> = ({
  header,
  user,
  menu,
  counts,
}) => {
  const { t, i18n } = useTranslation("common");
  const { setOpenMobile } = useSidebar();
  const {
    history,
    onBack,
    onForward,
    currentHref,
    findItemByHref,
    findParentByHref,
    isActive,
  } = useMenu(menu);

  // Moving between a menu and its submenu keeps keyboard focus in the menu
  // that becomes active: into a submenu, on its Back row; out of one, on the
  // row that opened it. Applied once the new menu is the non-inert one.
  const focusAfterMove = useRef<{ from: string; row?: string } | null>(null);
  useEffect(() => {
    const move = focusAfterMove.current;
    if (!move || currentHref === move.from) {
      return;
    }
    const active = '[data-sidebar="content"]:not([inert])';
    const target = document.querySelector<HTMLElement>(
      move.row
        ? `${active} a[data-sidebar="menu-button"][href$="${move.row}"]`
        : `${active} [data-sidebar="menu-button"]`,
    );
    if (target) {
      target.focus();
      focusAfterMove.current = null;
    }
  }, [currentHref]);

  return (
    <Sidebar
      collapsible="icon"
      className="top-(--banner-height,0px) h-[calc(100svh-var(--banner-height,0px))]"
    >
      <SidebarHeader>
        {header ?? (
          <TurboLink
            href={pathsConfig.dashboard.user.index}
            className="flex items-center gap-2.5 p-2 transition-[padding] group-data-[collapsible=icon]:p-0.5"
          >
            <Icons.Logo className="text-primary size-6 shrink-0" />
            <span className="text-foreground truncate text-sm font-semibold tracking-tight group-data-[collapsible=icon]:hidden">
              NextJob
            </span>
          </TurboLink>
        )}
      </SidebarHeader>

      <div className="relative h-full overflow-clip">
        {Object.values(history)
          .filter(Boolean)
          .map((href, index) => {
            const item = findItemByHref(href);
            const parentHref = findParentByHref(href);

            const parentItem = parentHref ? findItemByHref(parentHref) : null;
            const currentMenu = item?.menu ?? parentItem?.menu ?? menu;

            return (
              <SidebarContent
                key={href}
                className={cn("h-full", {
                  // Hidden once faded out, so screen readers and audits never
                  // meet the menu that is not in use.
                  "pointer-events-none invisible absolute inset-x-0 top-0 opacity-0 blur-xs":
                    href !== currentHref,
                  "translate-x-4 rtl:-translate-x-4":
                    href !== currentHref && href === history.next,
                  "-translate-x-4 rtl:translate-x-4":
                    href !== currentHref && href === history.previous,
                })}
                style={{
                  // Visibility switches at once when a menu becomes active (so
                  // it can take focus) and only after the fade when it leaves.
                  transition: `${
                    index === 0
                      ? "translate 0.2s ease, opacity 0.2s ease, filter 0.2s ease"
                      : "translate 0.2s, opacity 0.2s, filter 0.2s"
                  }${href === currentHref ? "" : ", visibility 0s linear 0.2s"}`,
                }}
                inert={href !== currentHref}
              >
                {parentHref &&
                  (() => {
                    const title =
                      item?.title && isKey(item.title, i18n, "common")
                        ? t(item.title)
                        : item?.title;

                    return (
                      <div className="px-2">
                        <SidebarMenuButton
                          onClick={() => {
                            focusAfterMove.current = { from: href, row: href };
                            onBack();
                          }}
                          className="not-data-active:hover:bg-muted not-data-active:hover:text-foreground not-data-active:active:bg-muted not-data-active:active:text-foreground -mb-3 justify-between"
                          tooltip={title}
                        >
                          <Icons.ChevronLeft className="rtl:rotate-180" />
                          {title}
                          <div className="size-4 flex-none"></div>
                        </SidebarMenuButton>
                      </div>
                    );
                  })()}
                {currentMenu.map((group, index) => (
                  <SidebarGroup key={index}>
                    {group.label && (
                      <SidebarGroupLabel className="uppercase">
                        {isKey(group.label, i18n, "common")
                          ? t(group.label)
                          : group.label}
                      </SidebarGroupLabel>
                    )}
                    <SidebarMenu>
                      {group.items.map((item) => {
                        const title = isKey(item.title, i18n, "common")
                          ? t(item.title)
                          : item.title;

                        const active = isActive(item);

                        const props = {
                          tooltip: title,
                          onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
                            // The phone drawer closes in onNavigate, after
                            // the link has started navigating: closing it
                            // here can tear the link down first.
                            if (active) {
                              e.preventDefault();
                            }

                            if (item.menu) {
                              focusAfterMove.current = { from: currentHref };
                              onForward(item.href);
                            }
                          },
                          isActive: active,
                        };

                        const badgeCount = item.badgeKey
                          ? (counts?.[item.badgeKey] ?? 0)
                          : 0;

                        return (
                          <SidebarMenuItem key={item.href}>
                            <SidebarMenuButton
                              {...props}
                              // Indigo marks only the current page; hovering
                              // another row stays neutral (DESIGN.md).
                              className="not-data-active:hover:bg-muted not-data-active:hover:text-foreground not-data-active:active:bg-muted not-data-active:active:text-foreground"
                              render={
                                <TurboLink
                                  href={item.href}
                                  onNavigate={() =>
                                    requestAnimationFrame(() =>
                                      setOpenMobile(false),
                                    )
                                  }
                                />
                              }
                            >
                              {item.icon}
                              <span>{title}</span>
                              {item.menu && (
                                <Icons.ChevronRight
                                  aria-hidden
                                  className="ms-auto rtl:rotate-180"
                                />
                              )}
                            </SidebarMenuButton>
                            {!item.menu && badgeCount > 0 && (
                              <SidebarMenuBadge
                                className={cn(
                                  "tabular-nums",
                                  // Claims to review wait on the candidate:
                                  // the warning tone, like the page's count.
                                  item.badgeKey ===
                                    "claimsNeedingVerificationCount"
                                    ? "bg-warning/10 text-warning peer-hover/menu-button:text-warning peer-data-active/menu-button:text-warning dark:bg-warning/20"
                                    : "bg-muted text-muted-foreground peer-hover/menu-button:text-muted-foreground peer-data-active/menu-button:text-muted-foreground",
                                )}
                              >
                                {badgeCount}
                              </SidebarMenuBadge>
                            )}
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroup>
                ))}
              </SidebarContent>
            );
          })}
      </div>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <UserNavigation user={user} />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
};
