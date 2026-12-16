import * as React from "react";
import { Heading, Link, Preview, Text } from "react-email";

import { getTranslation } from "@workspace/i18n/server";
import { getOrigin } from "@workspace/shared/utils";

import { Button } from "./_components/button";
import { Layout } from "./_components/layout/layout";

import type { CommonEmailProps, EmailTemplate, EmailVariables } from "../types";

type Props = EmailVariables[typeof EmailTemplate.DAILY_DIGEST] &
  CommonEmailProps;

export const DailyDigest = async ({
  newMatches,
  followUpsDue,
  upcomingInterviews,
  dashboardUrl,
  locale,
}: Props) => {
  const { t } = await getTranslation({ locale, ns: "dashboard" });
  const origin = getOrigin(dashboardUrl);
  const hasContent =
    newMatches.length > 0 ||
    followUpsDue.length > 0 ||
    upcomingInterviews.length > 0;

  return (
    <Layout
      origin={origin}
      locale={locale}
      unsubscribe={{
        // Turning the digest off lives in the notification settings.
        url: `${origin}/dashboard/settings#notifications`,
        label: t("nextjob.digest.email.unsubscribe"),
      }}
    >
      <Preview>{t("nextjob.digest.email.preview")}</Preview>
      <Heading className="leading-tight tracking-tight">
        {t("nextjob.digest.email.heading")}
      </Heading>

      {!hasContent && <Text>{t("nextjob.digest.email.empty")}</Text>}

      {newMatches.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            {t("nextjob.digest.email.newMatchesHeading", {
              count: newMatches.length,
            })}
          </Heading>
          {newMatches.map((match) => (
            <Text key={match.jobId}>
              <strong>
                {t("nextjob.digest.email.roleAtCompany", {
                  role: match.title,
                  company: match.company,
                })}
              </strong>
              <br />
              {t("nextjob.digest.email.fitScore", {
                score: match.overallScore,
              })}
              <br />
              {match.eligibilityUnverified && (
                <>
                  {t("nextjob.findJobs.workspace.needsReview")}
                  <br />
                </>
              )}
              <Link href={match.sourceUrl}>
                {match.sourceName ?? match.sourceUrl}
              </Link>
            </Text>
          ))}
        </>
      )}

      {followUpsDue.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            {t("nextjob.digest.email.followUpsHeading", {
              count: followUpsDue.length,
            })}
          </Heading>
          {followUpsDue.map((followUp) => (
            <Text key={followUp.applicationId}>
              <strong>
                {t("nextjob.digest.email.roleAtCompany", {
                  role: followUp.roleTitle,
                  company: followUp.company,
                })}
              </strong>
              <br />
              {followUp.daysWaiting !== null
                ? t("nextjob.digest.email.waitingDays", {
                    count: followUp.daysWaiting,
                  })
                : t("nextjob.digest.email.followUpFallback")}
            </Text>
          ))}
        </>
      )}

      {upcomingInterviews.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            {t("nextjob.digest.email.interviewsHeading", {
              count: upcomingInterviews.length,
            })}
          </Heading>
          {upcomingInterviews.map((interview) => (
            <Text key={interview.applicationId}>
              <strong>
                {t("nextjob.digest.email.roleAtCompany", {
                  role: interview.roleTitle,
                  company: interview.company,
                })}
              </strong>
              <br />
              {interview.scheduledAt
                ? t("nextjob.digest.email.scheduledFor", {
                    date: interview.scheduledAt,
                  })
                : t("nextjob.digest.email.interviewToBeScheduled")}
            </Text>
          ))}
        </>
      )}

      <Button href={dashboardUrl}>{t("nextjob.digest.email.cta")}</Button>
    </Layout>
  );
};

DailyDigest.subject = async ({ locale }: CommonEmailProps) => {
  const { t } = await getTranslation({ locale, ns: "dashboard" });
  return t("nextjob.digest.email.subject");
};

DailyDigest.PreviewProps = {
  locale: "en",
  newMatches: [
    {
      jobId: "job-preview-1",
      title: "Senior Full-Stack Engineer",
      company: "Acme Cloud Systems",
      overallScore: 88,
      sourceUrl: "https://remotive.com/remote-jobs/software-dev/example",
    },
  ],
  followUpsDue: [
    {
      applicationId: "app-preview-1",
      company: "NovaPay",
      roleTitle: "Staff AI Platform Engineer",
      dueAt: null,
      daysWaiting: 8,
    },
  ],
  upcomingInterviews: [
    {
      applicationId: "app-preview-2",
      company: "Orbit Design Labs",
      roleTitle: "Principal Frontend Architect",
      scheduledAt: "2026-11-18T10:00:00.000Z",
    },
  ],
  dashboardUrl: "http://localhost:3000/dashboard",
};

export default DailyDigest;
