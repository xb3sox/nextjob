import { router } from "expo-router";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-mobile/button";
import { Icons } from "@workspace/ui-mobile/icons";
import { Text } from "@workspace/ui-mobile/text";

import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth";
import { useIsRTL } from "~/lib/providers/i18n";
import { ThemeSettings } from "~/modules/user/settings/theme";

interface BaseHeaderProps {
  readonly onBack?: () => void;
  readonly title?: string;
}

export const BaseHeader = ({ onBack, title }: BaseHeaderProps) => {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation("common");
  // Back sits at the start edge and points toward it, in either direction.
  const BackIcon = useIsRTL() ? Icons.ChevronRight : Icons.ChevronLeft;

  return (
    <View
      className="bg-background"
      style={{
        paddingTop: Platform.select({
          ios: insets.top + 8,
          android: insets.top + 16,
        }),
      }}
    >
      <View className="h-12 w-full flex-row items-center justify-center gap-3 pb-1">
        {onBack && (
          <Button
            size="icon"
            variant="outline"
            aria-label={t("back")}
            onPress={() => onBack()}
            className="absolute bottom-2"
            style={{ start: 24 }}
          >
            <BackIcon
              width={22}
              height={22}
              className="text-muted-foreground"
            />
          </Button>
        )}

        {title && (
          <Text className="mt-0.5 leading-none font-medium">{title}</Text>
        )}
      </View>
    </View>
  );
};

export const UserHeader = () => {
  const insets = useSafeAreaInsets();
  const name = authClient.useSession().data?.user.name;
  const { t } = useTranslation("common");

  return (
    <View
      className="bg-background w-full flex-row items-center justify-between ps-4 pe-6 pb-1"
      style={{
        paddingTop: Platform.select({
          ios: insets.top,
          android: insets.top + 8,
        }),
      }}
    >
      <Button
        testID="user-menu"
        size="sm"
        variant="ghost"
        accessibilityLabel={t("account")}
        onPress={() =>
          router.navigate(pathsConfig.dashboard.user.settings.index)
        }
      >
        <Icons.UserRound size={20} className="text-primary" />
        {name ? (
          <Text numberOfLines={1} className="max-w-44">
            {name}
          </Text>
        ) : null}
      </Button>
      <ThemeSettings>
        <Button
          size="icon"
          variant="ghost"
          accessibilityLabel={t("theme.customization.label")}
        >
          <Icons.PaintBucket size={20} className="text-primary" />
        </Button>
      </ThemeSettings>
    </View>
  );
};
