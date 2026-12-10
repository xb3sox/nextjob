import { BillingReference } from "@workspace/billing";

interface BillingReferenceInput {
  readonly userId: string;
  readonly activeOrganizationId?: string | null;
  readonly memberOrganizationId?: string;
  readonly canReadOrganizationBilling: boolean;
  readonly canManageOrganizationBilling: boolean;
}

export const resolveBillingReferences = ({
  userId,
  activeOrganizationId,
  memberOrganizationId,
  canReadOrganizationBilling,
  canManageOrganizationBilling,
}: BillingReferenceInput) => {
  const personal = { id: userId, type: BillingReference.USER } as const;
  if (!activeOrganizationId) {
    return { personal, legacy: null, store: personal, restore: personal };
  }

  if (
    !canReadOrganizationBilling ||
    activeOrganizationId !== memberOrganizationId
  ) {
    return { personal, legacy: null, store: null, restore: null };
  }

  const legacy = {
    id: activeOrganizationId,
    type: BillingReference.ORGANIZATION,
  } as const;
  return {
    personal,
    legacy,
    store: legacy,
    restore: canManageOrganizationBilling ? legacy : null,
  };
};
