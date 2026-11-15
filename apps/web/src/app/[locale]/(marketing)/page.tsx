import { pathsConfig } from "~/config/paths";
import { getMetadata } from "~/lib/metadata";
import { Faq } from "~/modules/marketing/home/faq";
import { Features } from "~/modules/marketing/home/features";
import { Hero } from "~/modules/marketing/home/hero";
import { Proof } from "~/modules/marketing/home/proof";

export const generateMetadata = getMetadata({
  title: "marketing:home.seo.title",
  description: "marketing:product.description",
  path: pathsConfig.index,
});

export default function HomePage() {
  return (
    <>
      <Hero />
      <Features />
      <Proof />
      <Faq />
    </>
  );
}
