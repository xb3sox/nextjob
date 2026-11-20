import { Icons } from "@workspace/ui-web/icons";

import { pathsConfig } from "~/config/paths";
import { getTranslation } from "~/lib/i18n";
import { TurboLink } from "~/modules/common/turbo-link";
import { ReceiptMini } from "~/modules/marketing/home/illustrations/minis";
import { SealMark } from "~/modules/marketing/home/illustrations/seal";

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { t } = await getTranslation({ ns: "common" });
  const { t: tm } = await getTranslation({ ns: "marketing" });

  return (
    <main className="grid w-full flex-1 lg:grid-cols-2">
      <section className="flex h-full flex-col items-center justify-center p-6 lg:p-10">
        <header className="text-foreground -mt-1 mb-auto flex self-start justify-self-start">
          <TurboLink
            href={pathsConfig.index}
            className="flex shrink-0 items-center gap-3"
            aria-label={t("home")}
          >
            <Icons.Logo className="text-primary h-8" />
            <Icons.LogoText className="text-foreground h-4" />
          </TurboLink>
        </header>
        <div className="mt-16 mb-auto flex w-full max-w-md flex-col gap-6 pb-16">
          {children}
        </div>
      </section>

      {/* The brand's ledger: the seal, the promise, and a receipt like the
          one every submission gets. Drawn from tokens, so it follows the
          theme and the reading direction (it replaced a stock photo). */}
      <aside className="bg-muted/60 border-border relative hidden flex-1 flex-col justify-center gap-10 border-s p-12 lg:flex">
        <SealMark className="text-secondary size-16" />
        <div className="flex max-w-md flex-col gap-3">
          <p className="text-3xl font-semibold tracking-tight text-balance">
            {tm("product.title")}
          </p>
          <p className="text-muted-foreground text-pretty">
            {tm("product.description")}
          </p>
        </div>
        <div className="border-border bg-background max-w-sm rounded-lg border p-4 shadow-xs">
          <ReceiptMini
            lines={[
              {
                label: tm("features.items.receipts.mini.applicationLabel"),
                value: tm("features.items.receipts.mini.applicationValue"),
                strong: true,
              },
              {
                label: tm("features.items.receipts.mini.sentLabel"),
                value: tm("features.items.receipts.mini.sentValue"),
                strong: true,
              },
              {
                label: tm("features.items.receipts.mini.payloadLabel"),
                value: tm("hero.receipt.digest"),
              },
            ]}
            verify={tm("features.items.receipts.mini.verify")}
          />
        </div>
      </aside>
    </main>
  );
}
