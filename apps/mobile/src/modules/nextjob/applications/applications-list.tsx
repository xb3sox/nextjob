import { useQuery } from "@tanstack/react-query";
import { Image } from "expo-image";
import { FlatList, View } from "react-native";

import { Badge } from "@workspace/ui-mobile/badge";
import { Card, CardContent } from "@workspace/ui-mobile/card";
import { Text } from "@workspace/ui-mobile/text";

import { api } from "~/lib/api";

interface ApplicationItem {
  id: string;
  company: string;
  logo: string;
  title: string;
  status: string;
  date: string;
}

const MOCK_APPLICATIONS: ApplicationItem[] = [
  {
    id: "mock-app-1",
    company: "Stripe",
    logo: "https://ui-avatars.com/api/?name=Stripe&background=0f172a&color=ffffff",
    title: "Senior Frontend Engineer",
    status: "Needs Approval",
    date: "Today",
  },
  {
    id: "mock-app-2",
    company: "Vercel",
    logo: "https://ui-avatars.com/api/?name=Vercel&background=065f46&color=ffffff",
    title: "Staff Platform Engineer",
    status: "Confirmed",
    date: "Oct 26",
  },
  {
    id: "mock-app-3",
    company: "Linear",
    logo: "https://ui-avatars.com/api/?name=Linear&background=1e293b&color=ffffff",
    title: "Product Engineer",
    status: "Interview",
    date: "Oct 24",
  },
];

function getStatusClasses(status: string): { badge: string; text: string } {
  switch (status) {
    case "Needs Approval":
    case "Submission Uncertain":
      return {
        badge: "bg-amber-500/10 border-amber-500/25",
        text: "text-amber-700 dark:text-amber-300",
      };
    case "Confirmed":
    case "Ready":
    case "Offer":
      return {
        badge: "bg-emerald-500/10 border-emerald-500/25",
        text: "text-emerald-700 dark:text-emerald-300",
      };
    case "Interview":
    case "Submitting":
      return {
        badge: "bg-blue-500/10 border-blue-500/25",
        text: "text-blue-700 dark:text-blue-300",
      };
    case "Failed":
    case "Rejected":
      return {
        badge: "bg-red-500/10 border-red-500/25",
        text: "text-red-700 dark:text-red-300",
      };
    default:
      return {
        badge: "bg-muted border-border",
        text: "text-muted-foreground",
      };
  }
}

export function ApplicationsList() {
  const { data: applications } = useQuery({
    queryKey: ["nextjob", "applications", "list"],
    queryFn: async (): Promise<ApplicationItem[]> => {
      try {
        const res = await api.nextjob.applications.$get();
        if (!res.ok) return MOCK_APPLICATIONS;
        const json = await res.json();
        return json.applications.map((app) => ({
          id: app.id,
          company: app.company,
          logo: `https://ui-avatars.com/api/?name=${encodeURIComponent(app.company)}&background=0f172a&color=ffffff`,
          title: app.roleTitle,
          status: app.uiStatus,
          date: new Date(app.updatedAt).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
        }));
      } catch {
        return MOCK_APPLICATIONS;
      }
    },
    initialData: MOCK_APPLICATIONS,
  });

  return (
    <FlatList
      data={applications}
      keyExtractor={(item) => item.id}
      showsVerticalScrollIndicator={false}
      contentContainerClassName="gap-3.5 py-4 pb-10"
      ListHeaderComponent={
        <View className="mb-1">
          <Text className="text-2xl font-bold">Applications</Text>
          <Text className="text-muted-foreground">
            Approval queue & submission receipts
          </Text>
        </View>
      }
      ListEmptyComponent={
        <Card>
          <CardContent className="items-center py-8">
            <Text className="font-semibold">No applications yet</Text>
            <Text className="text-muted-foreground mt-1 text-center text-xs">
              Stage roles from the job feed to build your approval queue.
            </Text>
          </CardContent>
        </Card>
      }
      renderItem={({ item: app }) => {
        const colors = getStatusClasses(app.status);
        return (
          <Card>
            <CardContent className="flex-row items-center gap-4 p-4">
              <Image
                source={{ uri: app.logo }}
                style={{ width: 48, height: 48, borderRadius: 12 }}
                contentFit="cover"
              />
              <View className="flex-1 gap-1">
                <Text className="text-base font-bold" numberOfLines={1}>
                  {app.title}
                </Text>
                <Text className="text-muted-foreground text-sm">
                  {app.company}
                </Text>

                <View className="mt-2 flex-row items-center justify-between">
                  <Badge variant="outline" className={colors.badge}>
                    <Text className={`text-xs font-semibold ${colors.text}`}>
                      {app.status}
                    </Text>
                  </Badge>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-muted-foreground text-xs"
                  >
                    {app.date}
                  </Text>
                </View>
              </View>
            </CardContent>
          </Card>
        );
      }}
    />
  );
}
