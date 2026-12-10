import { Redirect } from "expo-router";

import { pathsConfig } from "~/config/paths";

// Existing links still resolve through the normal signed-in setup flow.
export default function LegacyPaywallStep() {
  return <Redirect href={pathsConfig.index} />;
}
