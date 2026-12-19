"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Input } from "@workspace/ui-web/input";
import { Textarea } from "@workspace/ui-web/textarea";

import { deadlineInput, deadlineInstants } from "./reply-deadline";

import type {
  applicationItemSchema,
  applicationOfferPayloadSchema,
  offerChangeResultSchema,
  offerComparisonSchema,
  offerSummarySchema,
  offerTermsSchema,
} from "@workspace/api/schema";
import type { ReactNode } from "react";
import type * as z from "zod";

type Application = z.infer<typeof applicationItemSchema>;
type OfferChange = z.infer<typeof applicationOfferPayloadSchema>;
type OfferSummary = z.infer<typeof offerSummarySchema>;
type OfferComparison = z.infer<typeof offerComparisonSchema>;
type OfferTerms = z.infer<typeof offerTermsSchema>;
type PayPeriod = NonNullable<OfferTerms["payPeriod"]>;
type WorkArrangement = NonNullable<OfferTerms["workArrangement"]>;
type Outcome = NonNullable<OfferSummary["decision"]>;

const PAY_PERIODS: readonly PayPeriod[] = [
  "year",
  "month",
  "week",
  "day",
  "hour",
];
const ARRANGEMENTS: readonly WorkArrangement[] = ["remote", "hybrid", "onsite"];
const OUTCOMES: readonly Outcome[] = ["accepted", "declined", "withdrawn"];
const fieldStyle = "grid gap-1 text-sm";
const selectStyle =
  "border-input bg-background h-9 rounded-md border px-2 text-sm";
const subscribeTimeZone = () => () => undefined;
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => "UTC";
const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
/** A candidate-owned read; any failure leaves the view unchanged. */
const readJson = async <T,>(url: string): Promise<T | null> => {
  try {
    const response = await fetch(url);
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
};
const readOffers = () =>
  readJson<{ offers: OfferSummary[]; otherActiveReminders: number }>(
    "/api/nextjob/applications/offers",
  );
const readComparison = (first: string, second: string) =>
  readJson<OfferComparison>(
    `/api/nextjob/applications/offers/compare?${new URLSearchParams({ first, second }).toString()}`,
  );
const TERM_KEYS = [
  "source",
  "basePay",
  "benefits",
  "location",
  "workArrangement",
  "deadline",
  "priorities",
] as const;
type TermKey = (typeof TERM_KEYS)[number];

/**
 * The offer on one application: recorded terms (unknown stays unknown), a
 * comparison with another offer, an editable reply draft and the decision.
 */
export function OfferCard({
  application,
  onSaved,
}: {
  application: Application;
  onSaved: (app: Application) => void;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const offer = application.offerDetails ?? {};
  const zone = useSyncExternalStore(
    subscribeTimeZone,
    browserTimeZone,
    serverTimeZone,
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "failed" | null>(null);
  const [isEditing, setEditing] = useState(false);
  const [offers, setOffers] = useState<OfferSummary[]>([]);
  const [compareWith, setCompareWith] = useState("");
  const [comparison, setComparison] = useState<OfferComparison | null>(null);
  const [otherReminders, setOtherReminders] = useState(0);
  const [draft, setDraft] = useState(offer.draft ?? "");
  const [form, setForm] = useState(() => toForm(offer, zone));
  const deadlineOptions = useMemo(
    () => deadlineInstants(form.deadline, form.deadlineZone),
    [form.deadline, form.deadlineZone],
  );
  const zoneOptions = useMemo(
    () => [
      ...new Set([
        zone,
        "UTC",
        form.deadlineZone,
        ...Intl.supportedValuesOf("timeZone"),
      ]),
    ],
    [zone, form.deadlineZone],
  );

  // Summaries come from the server; save() reloads them after each change.
  useEffect(() => {
    let isCurrent = true;
    const load = async () => {
      const body = await readOffers();
      if (!isCurrent || !body) return;
      setOffers(body.offers);
      setOtherReminders(body.otherActiveReminders);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, []);

  // Only the latest selection may set the comparison.
  const comparing = useRef("");
  async function compare(otherId: string) {
    comparing.current = otherId;
    setCompareWith(otherId);
    setComparison(null);
    if (!otherId) return;
    const result = await readComparison(application.id, otherId);
    if (comparing.current === otherId) setComparison(result);
  }

  const summary = offers.find((item) => item.applicationId === application.id);
  const others = offers.filter((item) => item.applicationId !== application.id);
  const decision = offer.decision?.outcome ?? null;

  async function save(change: OfferChange) {
    if (busy) return false;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/nextjob/applications/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as z.infer<
        typeof offerChangeResultSchema
      >;
      setOtherReminders(result.otherActiveReminders);
      onSaved(result.application);
      setNotice("saved");
      const body = await readOffers();
      if (body) setOffers(body.offers);
      if (comparing.current) void compare(comparing.current);
      return true;
    } catch {
      setNotice("failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  const unknown = t("nextjob.applications.offer.unknown");
  const money = (amount: number, currency: string) => {
    try {
      return new Intl.NumberFormat(i18n.language, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      // A legacy free-text currency: show the recorded label as is.
      return `${amount} ${currency}`;
    }
  };
  const formatDeadline = (at: string, timeZone: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(at));
  const list = (items: string[] | undefined) =>
    items && items.length > 0 ? items.join(" · ") : unknown;
  const comparisonText = ({ pay, second }: OfferComparison) => {
    const other = `${second.roleTitle} · ${second.company}`;
    if (pay.status === "incomplete")
      return t("nextjob.applications.offer.compare.incomplete");
    if (pay.status === "differentCurrencies")
      return t("nextjob.applications.offer.compare.differentCurrencies", {
        first: pay.currencies[0],
        second: pay.currencies[1],
      });
    if (pay.difference === 0)
      return t("nextjob.applications.offer.compare.equal", { other });
    const amount = money(Math.abs(pay.difference), pay.currency);
    return pay.difference > 0
      ? t("nextjob.applications.offer.compare.higher", { other, amount })
      : t("nextjob.applications.offer.compare.lower", { other, amount });
  };

  const terms: { key: TermKey; value: ReactNode }[] = [
    { key: "source", value: offer.source ?? unknown },
    {
      key: "basePay",
      value:
        offer.baseSalary !== undefined && offer.currency ? (
          <bdi>
            {money(offer.baseSalary, offer.currency)}
            {offer.payPeriod
              ? ` / ${t(`nextjob.applications.offer.periods.${offer.payPeriod}`)}`
              : ` · ${t("nextjob.applications.offer.periodUnknown")}`}
          </bdi>
        ) : (
          unknown
        ),
    },
    { key: "benefits", value: list(offer.benefits) },
    { key: "location", value: offer.location ?? unknown },
    {
      key: "workArrangement",
      value: offer.workArrangement
        ? t(`nextjob.applications.offer.arrangements.${offer.workArrangement}`)
        : unknown,
    },
    {
      key: "deadline",
      value: offer.deadline ? (
        <>
          {formatDeadline(offer.deadline.at, offer.deadline.timeZone)}{" "}
          <bdi>{offer.deadline.timeZone}</bdi>
        </>
      ) : (
        unknown
      ),
    },
    { key: "priorities", value: list(offer.priorities) },
  ];

  const chosenDeadline =
    deadlineOptions.length === 1 ? deadlineOptions[0] : form.repeatedInstant;
  const isDeadlineInvalid = Boolean(form.deadline && !chosenDeadline);

  return (
    <section
      className="grid gap-3"
      aria-label={t("nextjob.applications.offer.title")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">
          {t("nextjob.applications.offer.title")}
        </h3>
        {summary?.deadlineStatus === "expired" && (
          <Badge variant="destructive">
            {t("nextjob.applications.offer.expired")}
          </Badge>
        )}
        {decision && (
          <Badge variant="success">
            {t(`nextjob.applications.offer.outcomes.${decision}`)}
          </Badge>
        )}
      </div>
      <p className="text-muted-foreground text-sm">
        {t("nextjob.applications.offer.received")}
      </p>

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        {terms.map((term) => (
          <div key={term.key} className="grid gap-0.5">
            <dt className="text-muted-foreground">
              {t(`nextjob.applications.offer.terms.${term.key}`)}
            </dt>
            <dd className="break-words">{term.value}</dd>
          </div>
        ))}
      </dl>

      {isEditing ? (
        <form
          className="grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (isDeadlineInvalid) return;
            const terms = fromForm(form, chosenDeadline);
            if (
              await save({
                action: "terms",
                applicationId: application.id,
                terms,
              })
            )
              setEditing(false);
          }}
        >
          <label className={fieldStyle}>
            {t("nextjob.applications.offer.terms.source")}
            <Input
              value={form.source}
              maxLength={160}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.currency")}
              <Input
                value={form.currency}
                maxLength={3}
                pattern="[A-Za-z]{3}"
                autoCapitalize="characters"
                dir="ltr"
                onChange={(e) =>
                  setForm({ ...form, currency: e.target.value.toUpperCase() })
                }
              />
            </label>
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.terms.basePay")}
              <Input
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                dir="ltr"
                value={form.baseSalary}
                onChange={(e) =>
                  setForm({ ...form, baseSalary: e.target.value })
                }
              />
            </label>
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.period")}
              <select
                className={selectStyle}
                value={form.payPeriod}
                onChange={(e) =>
                  setForm({
                    ...form,
                    payPeriod:
                      PAY_PERIODS.find((p) => p === e.target.value) ?? "",
                  })
                }
              >
                <option value="">{unknown}</option>
                {PAY_PERIODS.map((period) => (
                  <option key={period} value={period}>
                    {t(`nextjob.applications.offer.periods.${period}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className={fieldStyle}>
            {t("nextjob.applications.offer.terms.benefits")}
            <Textarea
              rows={2}
              value={form.benefits}
              placeholder={t("nextjob.applications.offer.onePerLine")}
              onChange={(e) => setForm({ ...form, benefits: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.terms.location")}
              <Input
                value={form.location}
                maxLength={160}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </label>
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.terms.workArrangement")}
              <select
                className={selectStyle}
                value={form.workArrangement}
                onChange={(e) =>
                  setForm({
                    ...form,
                    workArrangement:
                      ARRANGEMENTS.find((a) => a === e.target.value) ?? "",
                  })
                }
              >
                <option value="">{unknown}</option>
                {ARRANGEMENTS.map((arrangement) => (
                  <option key={arrangement} value={arrangement}>
                    {t(
                      `nextjob.applications.offer.arrangements.${arrangement}`,
                    )}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.terms.deadline")}
              <Input
                type="datetime-local"
                value={form.deadline}
                aria-invalid={isDeadlineInvalid}
                onChange={(e) =>
                  setForm({
                    ...form,
                    deadline: e.target.value,
                    repeatedInstant: "",
                  })
                }
              />
            </label>
            <label className={fieldStyle}>
              {t("nextjob.applications.offer.deadlineZone")}
              <select
                className={selectStyle}
                value={form.deadlineZone}
                onChange={(e) =>
                  setForm({
                    ...form,
                    deadlineZone: e.target.value,
                    repeatedInstant: "",
                  })
                }
              >
                {zoneOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {form.deadline && deadlineOptions.length === 0 && (
            <p role="alert" className="text-destructive text-sm">
              {t("nextjob.applications.replies.skippedMinute")}
            </p>
          )}
          {deadlineOptions.length > 1 && (
            <label className={fieldStyle}>
              {t("nextjob.applications.replies.repeatedMinute")}
              <select
                required
                className={selectStyle}
                value={form.repeatedInstant}
                onChange={(e) =>
                  setForm({ ...form, repeatedInstant: e.target.value })
                }
              >
                <option value="">
                  {t("nextjob.applications.replies.chooseOffset")}
                </option>
                {deadlineOptions.map((at) => (
                  <option key={at} value={at}>
                    {new Intl.DateTimeFormat(i18n.language, {
                      timeZone: form.deadlineZone,
                      hour: "numeric",
                      minute: "2-digit",
                      timeZoneName: "shortOffset",
                    }).format(new Date(at))}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className={fieldStyle}>
            {t("nextjob.applications.offer.terms.priorities")}
            <Textarea
              rows={2}
              value={form.priorities}
              placeholder={t("nextjob.applications.offer.onePerLine")}
              onChange={(e) => setForm({ ...form, priorities: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || isDeadlineInvalid}>
              {t("nextjob.applications.offer.saveTerms")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              {t("nextjob.applications.replies.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          variant="outline"
          className="justify-self-start"
          disabled={busy}
          onClick={() => {
            setForm(toForm(offer, zone));
            setEditing(true);
          }}
        >
          {t("nextjob.applications.offer.editTerms")}
        </Button>
      )}

      {others.length > 0 && (
        <div className="grid gap-2">
          <label className={fieldStyle}>
            {t("nextjob.applications.offer.compareWith")}
            <select
              className={selectStyle}
              value={compareWith}
              onChange={(e) => void compare(e.target.value)}
            >
              <option value="">
                {t("nextjob.applications.offer.chooseOffer")}
              </option>
              {others.map((other) => (
                <option key={other.applicationId} value={other.applicationId}>
                  {other.roleTitle} · {other.company}
                </option>
              ))}
            </select>
          </label>
          {comparison && (
            <p className="text-sm" aria-live="polite">
              {comparisonText(comparison)}
            </p>
          )}
        </div>
      )}

      <label className={fieldStyle}>
        {t("nextjob.applications.offer.draft")}
        <Textarea
          rows={4}
          maxLength={5000}
          value={draft}
          placeholder={t("nextjob.applications.offer.draftPlaceholder")}
          onChange={(e) => setDraft(e.target.value)}
        />
      </label>
      <Button
        variant="outline"
        className="justify-self-start"
        disabled={busy || draft === (offer.draft ?? "")}
        onClick={() =>
          void save({ action: "draft", applicationId: application.id, draft })
        }
      >
        {t("nextjob.applications.offer.saveDraft")}
      </Button>

      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">
          {t("nextjob.applications.offer.decision")}
        </legend>
        <div className="flex flex-wrap gap-2">
          {OUTCOMES.map((outcome) => (
            <Button
              key={outcome}
              variant={decision === outcome ? "default" : "outline"}
              aria-pressed={decision === outcome}
              disabled={busy}
              onClick={() =>
                void save({
                  action: "decide",
                  applicationId: application.id,
                  outcome: decision === outcome ? null : outcome,
                })
              }
            >
              {t(`nextjob.applications.offer.decide.${outcome}`)}
            </Button>
          ))}
        </div>
      </fieldset>

      {decision === "accepted" && otherReminders > 0 && (
        <div className="grid gap-2 text-sm" role="status">
          <p>
            {offer.remindersPaused
              ? t("nextjob.applications.offer.pausedNote")
              : t("nextjob.applications.offer.pausePrompt", {
                  count: otherReminders,
                })}
          </p>
          <Button
            variant="outline"
            className="justify-self-start"
            disabled={busy}
            onClick={() =>
              void save({
                action: "pauseReminders",
                applicationId: application.id,
                paused: !offer.remindersPaused,
              })
            }
          >
            {offer.remindersPaused
              ? t("nextjob.applications.offer.resume")
              : t("nextjob.applications.offer.pause")}
          </Button>
        </div>
      )}

      {notice && (
        <p
          role={notice === "failed" ? "alert" : "status"}
          className="text-muted-foreground text-sm"
        >
          {t(`nextjob.applications.offer.${notice}`)}
        </p>
      )}
    </section>
  );
}

interface OfferForm {
  source: string;
  currency: string;
  baseSalary: string;
  payPeriod: PayPeriod | "";
  benefits: string;
  location: string;
  workArrangement: WorkArrangement | "";
  deadline: string;
  deadlineZone: string;
  repeatedInstant: string;
  priorities: string;
}

function toForm(
  offer: NonNullable<Application["offerDetails"]>,
  zone: string,
): OfferForm {
  const deadlineZone = offer.deadline?.timeZone ?? zone;
  return {
    source: offer.source ?? "",
    // Older records may hold a lowercase code; the API accepts upper case.
    currency: offer.currency?.toUpperCase() ?? "",
    baseSalary: offer.baseSalary === undefined ? "" : String(offer.baseSalary),
    payPeriod: offer.payPeriod ?? "",
    benefits: (offer.benefits ?? []).join("\n"),
    location: offer.location ?? "",
    workArrangement: offer.workArrangement ?? "",
    deadline: offer.deadline
      ? deadlineInput(offer.deadline.at, deadlineZone)
      : "",
    deadlineZone,
    repeatedInstant: "",
    priorities: (offer.priorities ?? []).join("\n"),
  };
}

/** Only filled fields are sent; an empty field stays unknown. */
function fromForm(form: OfferForm, deadlineAt: string | undefined): OfferTerms {
  const baseSalary = Number(form.baseSalary);
  const benefits = lines(form.benefits);
  const priorities = lines(form.priorities);
  return {
    source: form.source.trim() || undefined,
    currency: form.currency.trim() || undefined,
    baseSalary:
      form.baseSalary.trim() && Number.isFinite(baseSalary) && baseSalary > 0
        ? baseSalary
        : undefined,
    payPeriod: form.payPeriod || undefined,
    benefits: benefits.length > 0 ? benefits : undefined,
    location: form.location.trim() || undefined,
    workArrangement: form.workArrangement || undefined,
    deadline:
      form.deadline && deadlineAt
        ? { at: deadlineAt, timeZone: form.deadlineZone }
        : undefined,
    priorities: priorities.length > 0 ? priorities : undefined,
  };
}

/** Translation key and values describing the annual base pay comparison. */
