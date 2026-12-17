/**
 * Currencies Stripe sends with two decimals although they have none in use
 * (Stripe's "special cases"), so Intl's digit count would be off by 100.
 */
const STRIPE_DECIMALS: Readonly<Record<string, number>> = {
  ISK: 2,
  UGX: 2,
};

/**
 * Formats an amount given in the currency's minor unit (as Stripe sends it:
 * cents for USD, whole yen for JPY) for the reader's locale.
 */
export const formatMinorAmount = ({
  amount,
  currency,
  locale,
}: {
  amount: number;
  currency: string;
  locale?: string;
}) => {
  const code = currency.toUpperCase();
  const format = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: code,
  });
  const digits =
    STRIPE_DECIMALS[code] ??
    format.resolvedOptions().maximumFractionDigits ??
    2;
  return format.format(amount / 10 ** digits);
};

/** A calendar date (no time) for the reader's locale, in UTC. */
export const formatDate = (iso: string, locale?: string) =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(iso));
