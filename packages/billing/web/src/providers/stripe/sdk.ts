import { Stripe } from "stripe";

import { env } from "./env";

let stripeInstance: Stripe | null = null;

export const stripe = () => {
  stripeInstance ??= new Stripe(env.STRIPE_SECRET_KEY, {
    // Pinned on purpose. Without it the API version silently follows the SDK,
    // so a package bump would change the behaviour of every Stripe call
    // (checkout, subscriptions, webhooks). The config type only accepts the
    // SDK's latest version, so upgrading the package fails typecheck here
    // until someone has read the API changelog and moved this on purpose.
    apiVersion: "2026-11-18.endive",
  });

  return stripeInstance;
};
