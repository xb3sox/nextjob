"use client";

import { Icons } from "@workspace/ui-web/icons";

import { appConfig } from "~/config/app";
import { pathsConfig } from "~/config/paths";
import { ThemeControls } from "~/modules/common/theme";
import { TurboLink } from "~/modules/common/turbo-link";
import { CtaButton } from "~/modules/marketing/layout/cta-button";

import { MobileNavigation } from "./navigation/mobile-navigation";
import { Navigation } from "./navigation/navigation";

import type { Session } from "~/lib/auth/client";

const links = [
  // Visitors explore the page first; the dashboard is behind sign-in.
  {
    label: "marketing:nav.features",
    href: `${pathsConfig.index}#features`,
  },
  {
    label: "marketing:nav.howItWorks",
    href: `${pathsConfig.index}#how-it-works`,
  },
  {
    label: "billing:pricing.label",
    href: pathsConfig.marketing.pricing,
  },
  {
    label: "marketing:contact.label",
    href: pathsConfig.marketing.contact,
  },
] as const;

export const Header = ({
  initialSession,
}: {
  initialSession: Session | null;
}) => {
  return (
    <header className="bg-background border-border/60 sticky inset-0 top-(--banner-height,0px) z-40 w-full border-b py-3">
      <div className="flex items-center justify-between px-6 pe-4 sm:container">
        <TurboLink
          href={pathsConfig.index}
          className="flex shrink-0 items-center gap-3"
          aria-label={appConfig.name}
        >
          <Icons.Logo className="text-primary h-8" />
          <Icons.LogoText className="text-foreground h-4" />
        </TurboLink>

        <Navigation links={links} />

        <div className="flex items-center justify-center gap-2">
          <ThemeControls />
          <CtaButton
            className="hidden lg:inline-flex"
            initialSession={initialSession}
          />
          <MobileNavigation links={links} initialSession={initialSession} />
        </div>
      </div>
    </header>
  );
};
