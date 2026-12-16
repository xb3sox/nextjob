import { useQuery } from "@tanstack/react-query";
import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";
import { ScrollView } from "~/modules/common/styled";

import { PrepRow, PrepSection } from "./prep-section";
import { REFERRAL_STATUS_KEY } from "./prep-summary";

const PREFIX = "nextjob.network";

/**
 * Networking on mobile (#365): the candidate's contacts and referral
 * pipeline, read from the same endpoints as the web. Adding contacts and
 * moving referrals along stay on the web for now.
 */
export function NetworkScreen() {
  const { t } = useTranslation("dashboard");

  const contacts = useQuery({
    queryKey: ["nextjob", "network", "contacts"],
    queryFn: async () => {
      const res = await api.nextjob.network.contacts.$get();
      if (!res.ok) throw new Error("Failed to load contacts");
      return (await res.json()).contacts;
    },
  });
  const referrals = useQuery({
    queryKey: ["nextjob", "network", "referrals"],
    queryFn: async () => {
      const res = await api.nextjob.network.referrals.$get();
      if (!res.ok) throw new Error("Failed to load referrals");
      return (await res.json()).referrals;
    },
  });
  const contactName = (id: string) =>
    contacts.data?.find((contact) => contact.id === id)?.name ?? null;

  return (
    <ScrollView
      className="bg-background"
      contentContainerClassName="gap-8 px-6 py-6"
      showsVerticalScrollIndicator={false}
    >
      <Text className="text-muted-foreground">
        {t(`${PREFIX}.workspace.pageSubtitle`)}
      </Text>

      <PrepSection
        title={t(`${PREFIX}.contacts.title`)}
        subtitle={t(`${PREFIX}.contacts.subtitle`)}
        isPending={contacts.isPending}
        isError={contacts.isError}
        onRetry={() => void contacts.refetch()}
        loadFailed={t(`${PREFIX}.workspace.loadFailed`)}
        isEmpty={contacts.data?.length === 0}
        emptyTitle={t(`${PREFIX}.contacts.emptyTitle`)}
        emptyDesc={t(`${PREFIX}.contacts.emptyDesc`)}
      >
        {contacts.data?.map((contact, index) => (
          <PrepRow key={contact.id} isFirst={index === 0}>
            <Text className="font-medium">{contact.name}</Text>
            {contact.role || contact.company ? (
              <Text className="text-muted-foreground text-sm">
                {[contact.role, contact.company].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
            <Text className="text-muted-foreground text-xs">
              {contact.relationship}
            </Text>
          </PrepRow>
        ))}
      </PrepSection>

      <PrepSection
        title={t(`${PREFIX}.referrals.title`)}
        subtitle={t(`${PREFIX}.referrals.subtitle`)}
        isPending={referrals.isPending}
        isError={referrals.isError}
        onRetry={() => void referrals.refetch()}
        loadFailed={t(`${PREFIX}.workspace.loadFailed`)}
        isEmpty={referrals.data?.length === 0}
        emptyTitle={t(`${PREFIX}.referrals.emptyTitle`)}
        emptyDesc={t(`${PREFIX}.referrals.emptyDesc`)}
      >
        {referrals.data?.map((referral, index) => {
          const name = contactName(referral.contactId);
          const job = [referral.jobTitle, referral.company]
            .filter(Boolean)
            .join(" · ");
          const status = t(
            `${PREFIX}.referrals.${REFERRAL_STATUS_KEY[referral.status]}`,
          );
          return (
            <PrepRow key={referral.id} isFirst={index === 0}>
              <View className="flex-row items-baseline justify-between gap-3">
                <Text
                  className="shrink font-medium"
                  accessibilityLabel={job || t("nextjob.mobile.a11y.untitled")}
                >
                  {job || "—"}
                </Text>
                <Text
                  className="text-muted-foreground text-xs"
                  accessibilityLabel={t("nextjob.mobile.a11y.status", {
                    status,
                  })}
                >
                  {status}
                </Text>
              </View>
              {name ? (
                <Text className="text-muted-foreground text-sm">{name}</Text>
              ) : null}
            </PrepRow>
          );
        })}
      </PrepSection>
    </ScrollView>
  );
}
