import { pathsConfig } from "~/config/paths";
import { getMetadata } from "~/lib/metadata";
import { Faq } from "~/modules/marketing/home/faq";
import { Features } from "~/modules/marketing/home/features";
import { FinalCta } from "~/modules/marketing/home/final-cta";
import { Hero } from "~/modules/marketing/home/hero";
import { HowItWorks } from "~/modules/marketing/home/how-it-works";
import { Personas } from "~/modules/marketing/home/personas";
import { Platforms } from "~/modules/marketing/home/platforms";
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
      <Platforms />
      <Features />
      <HowItWorks />
      <Proof />
      <Personas />
      <PricingTeaser />
      <Faq />
      <FinalCta />
    </>
  );
}
