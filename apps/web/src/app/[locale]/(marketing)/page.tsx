import { redirect } from "next/navigation";

import { pathsConfig } from "~/config/paths";
import { getSession } from "~/lib/auth/server";
import { getMetadata } from "~/lib/metadata";
import { Features } from "~/modules/marketing/home/features";
import { Hero } from "~/modules/marketing/home/hero";

export const generateMetadata = getMetadata({
  title: "marketing:home.seo.title",
  description: "marketing:product.description",
});

export default async function HomePage() {
  const session = await getSession();

  if (session?.user) {
    return redirect(pathsConfig.dashboard.user.jobs);
  }

  return (
    <>
      <Hero />
      <Features />
    </>
  );
}
