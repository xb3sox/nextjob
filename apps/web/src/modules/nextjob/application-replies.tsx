"use client";

import { useMemo, useState, useSyncExternalStore } from "react";

import { useTranslation } from "@workspace/i18n";
import { Button } from "@workspace/ui-web/button";
import { Input } from "@workspace/ui-web/input";

import { deadlineInput, deadlineInstants } from "./reply-deadline";

import type {
  applicationItemSchema,
  applicationReplyPayloadSchema,
  pendingReplySchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type Application = z.infer<typeof applicationItemSchema>;
type Change = z.infer<typeof applicationReplyPayloadSchema>;
type Entry = NonNullable<Application["replyTracking"]>["entries"][number];

const kinds = ["receipt", "reply", "invitation", "rejection"] as const;
const localInput = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
const subscribeTimeZone = () => () => undefined;
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const serverTimeZone = () => "UTC";
const fieldStyle = "grid gap-1 text-sm";

export function ApplicationReplies({
  application,
  pending,
  onSaved,
}: {
  application: Application;
  pending: z.infer<typeof pendingReplySchema>[];
  onSaved: (app: Application, claimedId?: string) => void;
}) {
  const { t, i18n } = useTranslation("dashboard");
  const [entry, setEntry] = useState<Entry | null>(null);
  const [kind, setKind] = useState<Entry["kind"]>("receipt");
  const [source, setSource] = useState("");
  // Initialize the clock when the candidate opens the form, in their browser.
  const [time, setTime] = useState("");
  const [deadline, setDeadline] = useState("");
  const [deadlineZone, setDeadlineZone] = useState("UTC");
  const [repeatedInstant, setRepeatedInstant] = useState("");
  const [requestId, setRequestId] = useState("");
  const [isOpen, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<"saved" | "failed" | null>(null);
  const tracking = application.replyTracking;
  const [reminder, setReminder] = useState("");
  const [externalId, setExternalId] = useState(
    tracking?.association?.externalId ?? "",
  );
  const [provider, setProvider] = useState<"greenhouse" | "lever">(
    tracking?.association?.provider ?? "greenhouse",
  );
  const zone = useSyncExternalStore(
    subscribeTimeZone,
    browserTimeZone,
    serverTimeZone,
  );
  const possibleInstants = useMemo(
    () => deadlineInstants(deadline, deadlineZone),
    [deadline, deadlineZone],
  );
  const zoneOptions = useMemo(
    () => [
      ...new Set([
        zone,
        "UTC",
        deadlineZone,
        ...Intl.supportedValuesOf("timeZone"),
      ]),
    ],
    [zone, deadlineZone],
  );
  const format = (at: string, timeZone?: string) =>
    new Intl.DateTimeFormat(i18n.language, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: timeZone ?? zone,
    }).format(new Date(at));

  async function save(change: Change) {
    if (busy) return false;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/nextjob/applications/replies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error();
      onSaved(
        (await response.json()) as Application,
        change.action === "claim" ? change.deliveryId : undefined,
      );
      setNotice("saved");
      return true;
    } catch {
      setNotice("failed");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function open(item: Entry | null) {
    setEntry(item);
    setRequestId(item?.id ?? crypto.randomUUID());
    setKind(item?.kind ?? "receipt");
    setTime(localInput(item ? new Date(item.occurredAt) : new Date()));
    setSource(item?.source ?? "");
    const saved = item?.deadline;
    const timeZone = saved?.timeZone ?? zone;
    const minute = saved ? deadlineInput(saved.at, timeZone) : "";
    setDeadlineZone(timeZone);
    setDeadline(minute);
    // Existing API entries may have seconds or milliseconds. Preserve the
    // exact instant, including which occurrence of a repeated minute it was.
    const storedMinute = saved
      ? deadlineInstants(minute, timeZone).find((instant) => {
          const difference = Date.parse(saved.at) - Date.parse(instant);
          return difference >= 0 && difference < 60_000;
        })
      : undefined;
    setRepeatedInstant(storedMinute ?? "");
    setNotice(null);
    setOpen(true);
  }

  const rows = [...(tracking?.entries ?? [])].sort(
    (a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt),
  );
  return (
    <section
      className="grid gap-3"
      aria-label={t("nextjob.applications.replies.title")}
    >
      <h3 className="font-semibold">
        {t("nextjob.applications.replies.title")}
      </h3>
      {!rows.some((item) => item.kind !== "receipt") && (
        <p className="text-muted-foreground text-sm">
          {t("nextjob.applications.replies.unknown")}
        </p>
      )}
      <ul className="grid gap-3">
        {rows.map((item) => (
          <li key={item.id}>
            <strong>
              {t(`nextjob.applications.replies.kinds.${item.kind}`)}
            </strong>
            <p>
              <bdi>{item.source}</bdi> ·{" "}
              <time dateTime={item.occurredAt}>{format(item.occurredAt)}</time>
            </p>
            {item.deadline && (
              <p>
                {t("nextjob.applications.replies.deadline")} ·{" "}
                {format(item.deadline.at, item.deadline.timeZone)}{" "}
                <bdi>{item.deadline.timeZone}</bdi>
              </p>
            )}
            {item.origin === "candidate" && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => open(item)}
              >
                {t("nextjob.applications.replies.correct")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {isOpen ? (
        <form
          className="grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const chosenInstant =
              possibleInstants.length === 1
                ? possibleInstants[0]
                : repeatedInstant;
            if (deadline && !chosenInstant) return;
            const original = entry?.deadline;
            const keepOriginal =
              original &&
              chosenInstant &&
              original.timeZone === deadlineZone &&
              Date.parse(original.at) >= Date.parse(chosenInstant) &&
              Date.parse(original.at) - Date.parse(chosenInstant) < 60_000;
            const changed = {
              applicationId: application.id,
              id: requestId,
              kind,
              source,
              occurredAt:
                entry && time === localInput(new Date(entry.occurredAt))
                  ? entry.occurredAt
                  : new Date(time).toISOString(),
              deadline: keepOriginal
                ? original
                : chosenInstant
                  ? { at: chosenInstant, timeZone: deadlineZone }
                  : null,
            };
            if (
              await save(
                entry
                  ? { ...changed, action: "correct", revision: entry.revision }
                  : { ...changed, action: "add" },
              )
            )
              setOpen(false);
          }}
        >
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.kind")}
            <select
              value={kind}
              onChange={(event) =>
                setKind(
                  kinds.find((k) => k === event.target.value) ?? "receipt",
                )
              }
            >
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {t(`nextjob.applications.replies.kinds.${k}`)}
                </option>
              ))}
            </select>
          </label>
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.source")}
            <Input
              value={source}
              required
              maxLength={160}
              onChange={(e) => setSource(e.target.value)}
            />
          </label>
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.time")} · <bdi>{zone}</bdi>
            <Input
              type="datetime-local"
              required
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </label>
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.deadline")}
            <Input
              type="datetime-local"
              value={deadline}
              aria-invalid={Boolean(deadline && !possibleInstants.length)}
              onChange={(e) => {
                setDeadline(e.target.value);
                setRepeatedInstant("");
              }}
            />
          </label>
          {deadline && (
            <label className={fieldStyle}>
              {t("nextjob.applications.replies.deadlineZone")}
              <select
                value={deadlineZone}
                onChange={(e) => {
                  setDeadlineZone(e.target.value);
                  setRepeatedInstant("");
                }}
              >
                {zoneOptions.map((option) => (
                  <option value={option} key={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          )}
          {deadline && !possibleInstants.length && (
            <p role="alert">
              {t("nextjob.applications.replies.skippedMinute")}
            </p>
          )}
          {possibleInstants.length > 1 && (
            <label className={fieldStyle}>
              {t("nextjob.applications.replies.repeatedMinute")}
              <select
                required
                value={repeatedInstant}
                onChange={(e) => setRepeatedInstant(e.target.value)}
              >
                <option value="">
                  {t("nextjob.applications.replies.chooseOffset")}
                </option>
                {possibleInstants.map((at) => (
                  <option key={at} value={at}>
                    {new Intl.DateTimeFormat(i18n.language, {
                      timeZone: deadlineZone,
                      hour: "numeric",
                      minute: "2-digit",
                      timeZoneName: "shortOffset",
                    }).format(new Date(at))}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={busy || Boolean(deadline && !possibleInstants.length)}
            >
              {t("nextjob.applications.replies.save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {t("nextjob.applications.replies.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => open(null)}>
          {t("nextjob.applications.replies.add")}
        </Button>
      )}

      {pending.map((item) => (
        <div key={item.id} className="grid gap-1">
          <p>
            {t("nextjob.applications.replies.unassigned")} ·{" "}
            {t(`nextjob.applications.replies.kinds.${item.kind}`)} ·{" "}
            <bdi>{item.role}</bdi> · {format(item.occurredAt)} · Greenhouse{" "}
            <bdi>{item.externalId}</bdi>
          </p>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              void save({
                action: "claim",
                applicationId: application.id,
                deliveryId: item.id,
              })
            }
          >
            {t("nextjob.applications.replies.claim", {
              role: application.roleTitle,
              company: application.company,
            })}
          </Button>
        </div>
      ))}
      {application.pilotReply && (
        <div>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={tracking?.pilotOptIn ?? false}
              disabled={busy}
              onChange={(e) =>
                void save({
                  action: "pilotConsent",
                  applicationId: application.id,
                  optedIn: e.target.checked,
                })
              }
            />
            {t("nextjob.applications.replies.pilot")}
          </label>
          {application.pilotReply.commitment && (
            <p>
              {t("nextjob.applications.replies.promise")} ·{" "}
              {format(
                application.pilotReply.commitment.at,
                application.pilotReply.commitment.timeZone,
              )}{" "}
              <bdi>{application.pilotReply.commitment.timeZone}</bdi> ·{" "}
              <bdi>{application.pilotReply.commitment.source}</bdi>
            </p>
          )}
        </div>
      )}

      <details>
        <summary>{t("nextjob.applications.replies.reminder")}</summary>
        {tracking?.personalReminder && (
          <p>
            {format(
              tracking.personalReminder.at,
              tracking.personalReminder.timeZone,
            )}{" "}
            <bdi>{tracking.personalReminder.timeZone}</bdi>
          </p>
        )}
        <form
          className="grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await save({
                action: "remind",
                applicationId: application.id,
                reminder: {
                  at: new Date(reminder).toISOString(),
                  timeZone: zone,
                },
              })
            )
              setReminder("");
          }}
        >
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.reminder")} · <bdi>{zone}</bdi>
            <Input
              type="datetime-local"
              required
              value={reminder}
              onChange={(e) => setReminder(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {t("nextjob.applications.replies.save")}
          </Button>
          {tracking?.personalReminder && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void save({
                  action: "remind",
                  applicationId: application.id,
                  reminder: null,
                })
              }
            >
              {t("nextjob.applications.replies.clear")}
            </Button>
          )}
        </form>
      </details>
      <details>
        <summary>{t("nextjob.applications.replies.associate")}</summary>
        <p className="text-sm">
          {t("nextjob.applications.replies.associationHelp", {
            role: application.roleTitle,
            company: application.company,
          })}
        </p>
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void save({
              action: "associate",
              applicationId: application.id,
              association: { provider, externalId },
            });
          }}
        >
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.provider")}
            <select
              value={provider}
              onChange={(e) =>
                setProvider(e.target.value === "lever" ? "lever" : "greenhouse")
              }
            >
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
            </select>
          </label>
          <label className={fieldStyle}>
            {t("nextjob.applications.replies.externalId")}
            <Input
              value={externalId}
              required
              maxLength={160}
              onChange={(e) => setExternalId(e.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {t("nextjob.applications.replies.associate")}
          </Button>
          {tracking?.association && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                if (
                  await save({
                    action: "associate",
                    applicationId: application.id,
                    association: null,
                  })
                )
                  setExternalId("");
              }}
            >
              {t("nextjob.applications.replies.clear")}
            </Button>
          )}
        </form>
      </details>
      {notice && (
        <p role={notice === "failed" ? "alert" : "status"}>
          {t(`nextjob.applications.replies.${notice}`)}
        </p>
      )}
    </section>
  );
}
