"use client";

import { useState } from "react";

import { Button } from "@workspace/ui-web/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@workspace/ui-web/collapsible";
import { Icons } from "@workspace/ui-web/icons";

import type { ReactNode } from "react";

/**
 * Analytics are secondary to the page's task (PRODUCT.md "Actions over
 * analytics"): collapsed by default, after the work in DOM order. Closed
 * content is not mounted, so it renders and fetches only on demand.
 */
export const InsightsDisclosure = ({
  showLabel,
  hideLabel,
  children,
}: InsightsDisclosureProps) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="flex flex-col gap-4"
    >
      <CollapsibleTrigger
        render={<Button type="button" variant="outline" size="sm" />}
        className="self-start"
      >
        {isOpen ? (
          <Icons.ChevronUp data-icon="inline-start" />
        ) : (
          <Icons.ChevronDown data-icon="inline-start" />
        )}
        {isOpen ? hideLabel : showLabel}
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
};

interface InsightsDisclosureProps {
  showLabel: string;
  hideLabel: string;
  children: ReactNode;
}
