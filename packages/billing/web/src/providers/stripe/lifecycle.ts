import dayjs from "dayjs";
import * as z from "zod";

/**
 * Which lifecycle email (if any) a Stripe webhook event should send.
 *
 * Pure: no Stripe API, database or email calls. The idempotency key names
 * the billing fact, not the delivery, so a replayed or duplicated event
 * (Stripe retries, or sends the same fact under a new event id) maps to the
 * same key; the sender must claim that key before sending, once.
 *
 * Template ids match `@workspace/email`'s TRIAL_ENDING and PAYMENT_FAILED.
 */
export type LifecycleEmail =
  | {
      template: "trial-ending";
      customerId: string;
      idempotencyKey: string;
      variables: { trialEndsAt: string };
    }
  | {
      template: "payment-failed";
      customerId: string;
      idempotencyKey: string;
      variables: {
        amountDue: number;
        currency: string;
        nextAttemptAt: string | null;
      };
    };

const customerIdSchema = z
  .union([z.string().min(1), z.object({ id: z.string().min(1) })])
  .transform((customer) =>
    typeof customer === "string" ? customer : customer.id,
  );

const trialWillEndSchema = z.object({
  type: z.literal("customer.subscription.trial_will_end"),
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      customer: customerIdSchema,
      status: z.literal("trialing"),
      trial_end: z.number().int().positive(),
      // A trial already set to cancel will not renew: no "renews" email.
      cancel_at_period_end: z.literal(false).optional(),
      cancel_at: z.null().optional(),
    }),
  }),
});

const paymentFailedSchema = z.object({
  type: z.literal("invoice.payment_failed"),
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      customer: customerIdSchema,
      // What is still owed after any partial payment. A zero-charge invoice
      // (free pilot, fully discounted) owes nothing, so there is no failed
      // payment to tell anyone about.
      amount_remaining: z.number().int().positive(),
      currency: z.string().length(3),
      attempt_count: z.number().int().nonnegative(),
      next_payment_attempt: z.number().int().positive().nullable(),
    }),
  }),
});

const toIso = (unixSeconds: number) => dayjs.unix(unixSeconds).toISOString();

export const toLifecycleEmail = (event: unknown): LifecycleEmail | null => {
  const trial = trialWillEndSchema.safeParse(event);
  if (trial.success) {
    const subscription = trial.data.data.object;
    return {
      template: "trial-ending",
      customerId: subscription.customer,
      idempotencyKey: `stripe:trial-ending:${subscription.id}:${subscription.trial_end}`,
      variables: { trialEndsAt: toIso(subscription.trial_end) },
    };
  }

  const payment = paymentFailedSchema.safeParse(event);
  if (payment.success) {
    const invoice = payment.data.data.object;
    return {
      template: "payment-failed",
      customerId: invoice.customer,
      idempotencyKey: `stripe:payment-failed:${invoice.id}:${invoice.attempt_count}`,
      variables: {
        amountDue: invoice.amount_remaining,
        currency: invoice.currency,
        nextAttemptAt:
          invoice.next_payment_attempt === null
            ? null
            : toIso(invoice.next_payment_attempt),
      },
    };
  }

  return null;
};
