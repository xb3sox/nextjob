import { useEffect } from "react";

import { toMemberRole } from "@workspace/auth";
import { Provider, useCustomer } from "@workspace/billing-mobile";

import { authClient } from "~/lib/auth";
import { useI18nConfig } from "~/lib/providers/i18n";
import { resolveBillingReferences } from "~/modules/billing/lib/reference";

export const useBillingReferences = () => {
  const session = authClient.useSession();
  const member = authClient.useActiveMember();
  const userId = session.data?.user.id ?? "";
  const activeOrganizationId = session.data?.session.activeOrganizationId;
  const role = toMemberRole(member.data?.role);

  return {
    isPending:
      session.isPending || (Boolean(activeOrganizationId) && member.isPending),
    ...resolveBillingReferences({
      userId,
      activeOrganizationId,
      memberOrganizationId:
        member.data?.userId === userId ? member.data.organizationId : undefined,
      canReadOrganizationBilling: authClient.organization.checkRolePermission({
        permissions: { billing: ["read"] },
        role,
      }),
      canManageOrganizationBilling: authClient.organization.checkRolePermission(
        {
          permissions: { billing: ["update"] },
          role,
        },
      ),
    }),
  };
};

const Identity = () => {
  const { identify, reset } = useCustomer();
  const { personal, store, isPending } = useBillingReferences();
  const referenceId = store?.id;
  const referenceType = store?.type;

  useEffect(() => {
    if (isPending) return;
    if (!personal.id) {
      reset();
    } else if (referenceId && referenceType) {
      identify(referenceId, { referenceType });
    }
  }, [identify, isPending, personal.id, referenceId, referenceType, reset]);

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
