import { View } from "react-native";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Spinner } from "@workspace/ui-mobile/spinner";
import { Text } from "@workspace/ui-mobile/text";

import type { ReactNode } from "react";

interface PrepSectionProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly onRetry: () => void;
  readonly loadFailed: string;
  readonly isEmpty: boolean;
  readonly emptyTitle: string;
  readonly emptyDesc: string;
  readonly children: ReactNode;
}

/**
 * One list on the Interview prep or Networking screen, with its loading,
 * error (with retry) and empty states.
 */
export function PrepSection({
  title,
  subtitle,
  isPending,
  isError,
  onRetry,
  loadFailed,
  isEmpty,
  emptyTitle,
  emptyDesc,
  children,
}: PrepSectionProps) {
  const { t } = useTranslation("dashboard");
  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text role="heading" aria-level={2} className="text-lg font-semibold">
          {title}
        </Text>
        {subtitle ? (
          <Text className="text-muted-foreground text-sm">{subtitle}</Text>
        ) : null}
      </View>
      {isPending ? (
        <View className="items-center py-6">
          <Spinner />
        </View>
      ) : isError ? (
        <View className="border-border items-start gap-3 rounded-lg border p-4">
          <Text className="text-muted-foreground">{loadFailed}</Text>
          <Button variant="outline" size="sm" onPress={onRetry}>
            <Text>{t("nextjob.dashboard.retry")}</Text>
          </Button>
        </View>
      ) : isEmpty ? (
        <View className="border-border gap-1 rounded-lg border border-dashed p-4">
          <Text className="font-semibold">{emptyTitle}</Text>
          <Text className="text-muted-foreground text-sm">{emptyDesc}</Text>
        </View>
      ) : (
        <View className="border-border rounded-lg border">{children}</View>
      )}
    </View>
  );
}

/** A row in a PrepSection list; rows after the first get a divider. */
export function PrepRow({
  isFirst,
  children,
}: {
  readonly isFirst: boolean;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={isFirst ? "gap-1 p-4" : "border-border gap-1 border-t p-4"}
    >
      {children}
    </View>
  );
}
