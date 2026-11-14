import { redirect } from "next/navigation";

import { pathsConfig } from "~/config/paths";
import { getMetadata } from "~/lib/metadata";

export const generateMetadata = getMetadata({
  title: "common:home",
  description: "dashboard:organization.home.description",
});

export default function OrganizationPage() {
  return redirect(pathsConfig.dashboard.user.jobs);
}
