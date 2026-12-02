import { Redirect } from "expo-router";

import { useSetupSteps } from "~/app/(setup)/steps/_layout";
import { pathsConfig } from "~/config/paths";
import { authClient } from "~/lib/auth";
import { Spinner } from "~/modules/common/spinner";

export default function Index() {
  const { data, isPending } = authClient.useSession();
  const { step, isHydrated } = useSetupSteps();

  if (isPending) {
    return <Spinner modal={false} />;
  }

  if (!data) {
    return <Redirect href={pathsConfig.setup.welcome} />;
  }

  if (!isHydrated) {
    return <Spinner modal={false} />;
  }

  if (step) {
    return <Redirect href={step} />;
  }

  return <Redirect href={pathsConfig.dashboard.user.index} />;
}
