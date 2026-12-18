import type { TranslationKey } from "@workspace/i18n";
import type { Icon } from "@workspace/ui-web/icons";

/**
 * The namespaces the navigation translates with: the marketing route group
 * ships only these (and `common`) to the client (#557).
 */
type NavigationKey = TranslationKey<["marketing", "billing"]>;

export type NavigationLink =
  | {
      readonly label: NavigationKey;
      readonly href: string;
    }
  | {
      readonly label: NavigationKey;
      readonly items: NavigationLinkItem[] | readonly NavigationLinkItem[];
    };

export interface NavigationLinkItem {
  readonly title: NavigationKey;
  readonly description: NavigationKey;
  readonly href: string;
  readonly icon: Icon;
}

export interface NavigationProps {
  readonly links: NavigationLink[] | readonly NavigationLink[];
}
