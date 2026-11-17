"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";
import { toast } from "@workspace/ui-web/toast";

import type {
  followUpReminderItemSchema,
  upcomingInterviewItemSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type FollowUpReminder = z.infer<typeof followUpReminderItemSchema>;
type UpcomingInterview = z.infer<typeof upcomingInterviewItemSchema>;

interface RemindersPayload {
  readonly followUpsDue: FollowUpReminder[];
  readonly upcomingInterviews: UpcomingInterview[];
}

const formatDate = (isoDate: string, locale: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
};

export const RemindersStrip = () => {
  const { t, i18n } = useTranslation("dashboard");
  const [selectedAppId, setSelectedAppId] = useQueryState("id", parseAsString);
  const [reminders, setReminders] = useState<RemindersPayload | null>(null);
  const activeFetchControllerRef = useRef<AbortController | null>(null);

  // §3 P2-8: stage-aware localized draft, copied to the clipboard for the
  // candidate to send themselves — the system never sends anything.
  const copyFollowUpDraft = (item: FollowUpReminder) => {
    const params = new URLSearchParams({
      applicationId: item.applicationId,
      locale: i18n.language.startsWith("ar")
        ? "ar"
        : i18n.language.startsWith("es")
          ? "es"
          : "en",
    });
    void (async () => {
      try {
        const res = await fetch(
          `/api/nextjob/applications/follow-up-template?${params}`,
          { cache: "no-store" },
        );
        if (!res.ok) {
          toast.add({
            title: t("nextjob.reminders.draftFailed"),
            type: "error",
          });
          return;
        }
        const draft = (await res.json()) as {
          subject: string;
          body: string;
        };
        await navigator.clipboard.writeText(
          `${draft.subject}\n\n${draft.body}`,
        );
        toast.add({
          title: t("nextjob.reminders.draftCopied"),
          type: "success",
        });
      } catch {
        toast.add({
          title: t("nextjob.reminders.draftFailed"),
          type: "error",
        });
      }
    })();
  };

  useEffect(() => {
    const controller = new AbortController();
    activeFetchControllerRef.current = controller;

    fetch("/api/nextjob/reminders", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as RemindersPayload;
        if (!controller.signal.aborted) {
          setReminders(payload);
        }
        return null;
      })
      .catch(() => {
        // Reminders are supplementary; silently stay hidden on failure.
      })
      .finally(() => {
        if (activeFetchControllerRef.current === controller) {
          activeFetchControllerRef.current = null;
        }
      });

    return () => {
      controller.abort();
      activeFetchControllerRef.current = null;
    };
    // i18n.language is intentionally not a dependency: reminder payloads are
    // locale-agnostic and browser locale formatting happens at render time.
  }, []);

  if (!reminders) return null;
  if (
    reminders.followUpsDue.length === 0 &&
    reminders.upcomingInterviews.length === 0
  ) {
    return null;
  }

  const renderRow = (
    applicationId: string,
    company: string,
    roleTitle: string,
    meta: string,
    badge?: string,
  ) => {
    const isSelected = selectedAppId === applicationId;
    return (
      <button
        key={applicationId}
        type="button"
        onClick={() => void setSelectedAppId(applicationId)}
        aria-label={t("nextjob.reminders.openApplicationAria", {
          role: roleTitle,
          company,
        })}
        aria-current={isSelected ? "true" : undefined}
        className="hover:bg-accent/50 focus-visible:ring-ring/40 flex w-full cursor-pointer flex-wrap items-center gap-2 rounded-md px-2 py-1.5 text-start outline-none focus-visible:ring-[3px]"
      >
        <span className="text-foreground min-w-0 flex-1 truncate text-xs font-medium">
          {roleTitle}
        </span>
        {badge && (
          <Badge variant="secondary" className="text-[10px] tabular-nums">
            {badge}
          </Badge>
        )}
        <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
          {meta}
        </span>
        <Icons.ChevronRight className="text-muted-foreground size-3.5 shrink-0 rtl:rotate-180" />
      </button>
    );
  };

  return (
    <Card aria-label={t("nextjob.reminders.title")}>
      <CardHeader className="flex flex-row items-center gap-2 pb-2">
        <Icons.Clock className="text-primary size-4" />
        <CardTitle className="text-sm">
          {t("nextjob.reminders.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1">
          {reminders.followUpsDue.length > 0 ? (
            <>
              <CardDescription className="pb-1 text-[11px] font-medium">
                {t("nextjob.reminders.followUpsTitle")}
              </CardDescription>
              {reminders.followUpsDue.map((item) => (
                <div
                  key={item.applicationId}
                  className="flex items-center gap-1"
                >
                  <div className="min-w-0 flex-1">
                    {renderRow(
                      item.applicationId,
                      item.company,
                      item.roleTitle,
                      item.dueAt
                        ? t("nextjob.reminders.dueLabel", {
                            date: formatDate(item.dueAt, i18n.language),
                          })
                        : item.company,
                      t(`nextjob.reminders.stages.${item.stage}` as const),
                    )}
                  </div>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    onClick={() => copyFollowUpDraft(item)}
                    aria-label={t("nextjob.reminders.copyDraftAria", {
                      role: item.roleTitle,
                      company: item.company,
                    })}
                  >
                    <Icons.Copy />
                  </Button>
                </div>
              ))}
            </>
          ) : (
            <p className="text-muted-foreground px-2 text-[11px]">
              {t("nextjob.reminders.emptyHint")}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1">
          {reminders.upcomingInterviews.length > 0 ? (
            <>
              <CardDescription className="pb-1 text-[11px] font-medium">
                {t("nextjob.reminders.interviewsTitle")}
              </CardDescription>
              {reminders.upcomingInterviews.map((item) => (
                <div key={item.applicationId}>
                  {renderRow(
                    item.applicationId,
                    item.company,
                    item.roleTitle,
                    item.scheduledAt
                      ? t("nextjob.reminders.scheduledLabel", {
                          date: formatDate(item.scheduledAt, i18n.language),
                        })
                      : item.company,
                  )}
                </div>
              ))}
            </>
          ) : (
            <p className="text-muted-foreground px-2 text-[11px]">
              {t("nextjob.reminders.emptyHint")}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
