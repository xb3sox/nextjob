import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { I18nProvider, loadLocaleResources } from "@workspace/i18n";

import { PricingDisclaimer } from "../layout/disclaimer";

vi.mock("~/modules/common/turbo-link", () => ({
  TurboLink: ({
    href,
    children,
  }: {
    href: string;
    children?: React.ReactNode;
  }) => <a href={href}>{children}</a>,
}));

describe("PricingDisclaimer", () => {
  // #561: react-i18next keeps one process-wide instance, and every new i18n
  // instance replaces it. On the server a concurrent request in another
  // locale can do that mid-render, so text must come from the provider.
  it("renders the provider's locale when another locale owns the global instance", async () => {
    const [en, ar] = await Promise.all([
      loadLocaleResources("en"),
      loadLocaleResources("ar"),
    ]);

    const html = renderToStaticMarkup(
      <I18nProvider locale="en" defaultLocale="en" resources={en}>
        <I18nProvider locale="ar" defaultLocale="en" resources={ar}>
          <span />
        </I18nProvider>
        <PricingDisclaimer />
      </I18nProvider>,
    );

    expect(html).toContain("Start free with zero credit card required.");
    expect(html).toContain("Contact our team for custom or enterprise plans.");
  });
});
