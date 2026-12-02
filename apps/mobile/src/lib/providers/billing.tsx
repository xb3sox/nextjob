import { useEffect } from "react";

import { BillingReference } from "@workspace/billing";
import { Provider, useCustomer } from "@workspace/billing-mobile";

import { authClient } from "~/lib/auth";
import { useI18nConfig } from "~/lib/providers/i18n";

const Identity = () => {
  const { identify, reset } = useCustomer();
  const session = authClient.useSession();
  useEffect(() => {
    if (session.isPending) {
      return;
    }

    if (!session.data?.user) {
      reset();
      return;
    }

    identify(session.data.user.id, {
      referenceType: BillingReference.USER,
    });
  }, [session, identify, reset]);

  return null;
};

export const BillingProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => {
  const { locale } = useI18nConfig((state) => state.config);

  return (
    <Provider locale={locale}>
      {children}
      <Identity />
    </Provider>
  );
};
