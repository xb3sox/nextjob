import { pathsConfig } from "~/config/paths";
import { getMetadata } from "~/lib/metadata";
import { Comparison } from "~/modules/marketing/home/comparison";
import { Faq } from "~/modules/marketing/home/faq";
import { FinalCta } from "~/modules/marketing/home/final-cta";
import { Flow } from "~/modules/marketing/home/flow";
import { Hero } from "~/modules/marketing/home/hero";
import { PricingTeaser } from "~/modules/marketing/home/pricing-teaser";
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
      <Flow />
      <Proof />
      <Comparison />
      <PricingTeaser />
      <Faq />
      <FinalCta />
    </>
  );
}
