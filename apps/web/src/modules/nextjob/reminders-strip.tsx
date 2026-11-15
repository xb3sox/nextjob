"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useRef, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Badge } from "@workspace/ui-web/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Icons } from "@workspace/ui-web/icons";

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
                <div key={item.applicationId}>
                  {renderRow(
                    item.applicationId,
                    item.company,
                    item.roleTitle,
                    item.dueAt
                      ? t("nextjob.reminders.dueLabel", {
                          date: formatDate(item.dueAt, i18n.language),
                        })
                      : item.company,
                    item.daysWaiting !== null
                      ? t("nextjob.reminders.daysWaiting", {
                          count: item.daysWaiting,
                        })
                      : undefined,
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
