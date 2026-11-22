import dayjs from "dayjs";

import { ACTIVE_SUBSCRIPTION_STATUSES } from "../config";
import { SubscriptionStatus } from "../types";

export const getBillingPeriod = <
  Subscription extends {
    status: SubscriptionStatus;
    periodStartsAt: Date;
    periodEndsAt: Date;
    trialStartsAt?: Date | null;
    trialEndsAt?: Date | null;
  },
>(
  subscription: Subscription,
) => {
  const now = dayjs();

  const { startsAt, endsAt } =
    subscription.status === SubscriptionStatus.TRIALING
      ? {
          startsAt: subscription.trialStartsAt,
          endsAt: subscription.trialEndsAt,
        }
      : {
          startsAt: subscription.periodStartsAt,
          endsAt: subscription.periodEndsAt,
        };

  const total = dayjs(endsAt).diff(dayjs(startsAt), "millisecond");
  const elapsed = now.diff(dayjs(startsAt), "millisecond");
  const progress = Math.max(
    0,
    Math.min(100, Math.round((elapsed / total) * 100)),
  );

  const daysRemaining = Math.max(0, dayjs(endsAt).diff(now, "day"));

  return {
    startsAt,
    endsAt,
    progress,
    daysRemaining,
    trial: subscription.status === SubscriptionStatus.TRIALING,
  };
};

/**
 * The date an active or trialing subscription is set to end, or null when
 * nothing is scheduled (or the date has passed). Lets the UI say "Cancels on
 * ..." instead of showing a plain "Trialing" after the customer cancelled.
 */
export const getScheduledCancellation = <
  Subscription extends {
    status: SubscriptionStatus;
    // A string when the record crossed the network as JSON.
    cancelAt?: Date | string | null;
  },
>(
  subscription: Subscription,
  now: Date = new Date(),
) => {
  if (!subscription.cancelAt) return null;
  if (!ACTIVE_SUBSCRIPTION_STATUSES.includes(subscription.status)) return null;
  const cancelAt = new Date(subscription.cancelAt);
  if (Number.isNaN(cancelAt.getTime())) return null;
  return cancelAt.getTime() > now.getTime() ? cancelAt : null;
};

export const isSubscriptionActive = <
  Subscription extends {
    status: SubscriptionStatus;
  },
>(
  subscription: Subscription,
) => {
  return ACTIVE_SUBSCRIPTION_STATUSES.includes(subscription.status);
};
