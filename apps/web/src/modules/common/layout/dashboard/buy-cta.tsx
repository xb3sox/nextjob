import { cn } from "@workspace/ui";
import { Badge } from "@workspace/ui-web/badge";
import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { TurboLink } from "~/modules/common/turbo-link";

import type { SidebarCounts } from "./sidebar/types";

interface BuyCtaProps extends Omit<React.ComponentProps<"div">, "children"> {
  readonly counts?: SidebarCounts;
}

export const BuyCta = ({ counts, className, ...props }: BuyCtaProps) => {
  const pendingClaims = counts?.claimsNeedingVerificationCount ?? 0;

  return (
    <div
      className={cn(
        "m-1 flex flex-col gap-1.5 overflow-hidden transition-all duration-200 ease-out",
        "group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:h-0 group-data-[collapsible=icon]:opacity-0",
        className,
      )}
      {...props}
    >
      <TurboLink
        href={pathsConfig.dashboard.user.career}
        className="bg-muted/40 hover:bg-muted/70 hover:border-border/80 flex flex-col gap-1 rounded-xl border p-3 transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-foreground text-xs leading-tight font-semibold tracking-tight">
            Career Graph Readiness
          </span>
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0 text-[10px] font-medium text-emerald-700 tabular-nums dark:text-emerald-300"
          >
            {pendingClaims > 0 ? `${pendingClaims} pending` : "Verified"}
          </Badge>
        </div>
        <p className="text-muted-foreground line-clamp-2 text-[11px] leading-snug">
          {pendingClaims > 0
            ? "Confirm extracted evidence before tailoring resumes."
            : "All imported claims verified with zero-fabrication active."}
        </p>
      </TurboLink>

      <TurboLink
        href={pathsConfig.dashboard.user.settings.index}
        className="text-muted-foreground hover:text-foreground hover:bg-muted/50 flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors"
      >
        <span className="flex items-center gap-1.5">
          <Icons.ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Privacy &amp; Data Export</span>
        </span>
        <Icons.ArrowRight className="size-3 rtl:rotate-180" />
      </TurboLink>
    </div>
  );
};
