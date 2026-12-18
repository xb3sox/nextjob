import { RouteNamespaces } from "~/lib/providers/i18n";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RouteNamespaces group="dashboard">{children}</RouteNamespaces>;
}
