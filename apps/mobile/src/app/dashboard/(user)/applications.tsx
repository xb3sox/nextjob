import { View } from "react-native";

import { UserHeader } from "~/modules/common/layout/header";
import { ApplicationsList } from "~/modules/nextjob/applications/applications-list";

export default function ApplicationsScreen() {
  return (
    <View className="bg-background flex-1">
      <UserHeader />
      <View className="bg-background flex-1 px-6">
        <ApplicationsList />
      </View>
    </View>
  );
}
