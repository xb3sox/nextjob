import { View } from "react-native";

import { UserHeader } from "~/modules/common/layout/header";
import { TabSafeAreaView } from "~/modules/common/styled";
import { SwipeDeck } from "~/modules/nextjob/feed/swipe-deck";

export default function JobsScreen() {
  return (
    <View className="bg-background flex-1">
      <UserHeader />
      <TabSafeAreaView edges={{ bottom: true }}>
        <SwipeDeck />
      </TabSafeAreaView>
    </View>
  );
}
