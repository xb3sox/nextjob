import * as React from "react";
import { Heading, Preview, Text } from "react-email";

import { Button } from "./_components/button";
import { Layout } from "./_components/layout/layout";

import type { EmailTemplate, EmailVariables } from "../types";

type Props = EmailVariables[typeof EmailTemplate.DAILY_DIGEST];

export const DailyDigest = ({
  newMatches,
  followUpsDue,
  upcomingInterviews,
  dashboardUrl,
}: Props) => {
  const hasContent =
    newMatches.length > 0 ||
    followUpsDue.length > 0 ||
    upcomingInterviews.length > 0;

  return (
    <Layout>
      <Preview>Your NextJob daily digest</Preview>
      <Heading className="leading-tight tracking-tight">
        Your NextJob daily digest
      </Heading>

      {!hasContent && (
        <Text>
          Nothing needs your attention today. Check back tomorrow for new strong
          matches.
        </Text>
      )}

      {newMatches.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            New strong matches ({newMatches.length})
          </Heading>
          {newMatches.map((match) => (
            <Text key={match.jobId}>
              <strong>
                {match.title} at {match.company}
              </strong>
              <br />
              Fit score: {match.overallScore}/100
              <br />
              {match.sourceUrl}
            </Text>
          ))}
        </>
      )}

      {followUpsDue.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            Follow-ups due ({followUpsDue.length})
          </Heading>
          {followUpsDue.map((followUp) => (
            <Text key={followUp.applicationId}>
              <strong>
                {followUp.roleTitle} at {followUp.company}
              </strong>
              <br />
              {followUp.daysWaiting !== null
                ? `Waiting ${followUp.daysWaiting} day${followUp.daysWaiting === 1 ? "" : "s"} since submission.`
                : "A follow-up is due on your application."}
            </Text>
          ))}
        </>
      )}

      {upcomingInterviews.length > 0 && (
        <>
          <Heading as="h2" className="text-xl">
            Upcoming interviews ({upcomingInterviews.length})
          </Heading>
          {upcomingInterviews.map((interview) => (
            <Text key={interview.applicationId}>
              <strong>
                {interview.roleTitle} at {interview.company}
              </strong>
              <br />
              {interview.scheduledAt
                ? `Scheduled for ${interview.scheduledAt}.`
                : "Interview to be scheduled."}
            </Text>
          ))}
        </>
      )}

      <Button href={dashboardUrl}>Open your dashboard</Button>
    </Layout>
  );
};

DailyDigest.subject = "Your NextJob daily digest";

DailyDigest.PreviewProps = {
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
