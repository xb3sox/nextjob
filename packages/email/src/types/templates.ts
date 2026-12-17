export interface CommonEmailProps {
  readonly locale?: string;
}

const AuthEmailTemplate = {
  RESET_PASSWORD: "reset-password",
  MAGIC_LINK: "magic-link",
  SIGN_IN_OTP: "sign-in-otp",
  CONFIRM_EMAIL: "confirm-email",
  DELETE_ACCOUNT: "delete-account",
  CHANGE_EMAIL: "change-email",
  ORGANIZATION_INVITATION: "organization-invitation",
} as const;

type AuthEmailTemplate =
  (typeof AuthEmailTemplate)[keyof typeof AuthEmailTemplate];

type AuthEmailVariables = Record<
  Exclude<
    AuthEmailTemplate,
    | typeof AuthEmailTemplate.ORGANIZATION_INVITATION
    | typeof AuthEmailTemplate.SIGN_IN_OTP
  >,
  { url: string }
> & {
  [AuthEmailTemplate.SIGN_IN_OTP]: { url: string; otp: string };
  [AuthEmailTemplate.CHANGE_EMAIL]: {
    url: string;
    newEmail: string;
  };
  [AuthEmailTemplate.ORGANIZATION_INVITATION]: {
    url: string;
    inviter: string;
    organization: string;
  };
};

const NextJobEmailTemplate = {
  DAILY_DIGEST: "daily-digest",
  WELCOME: "welcome",
} as const;

type NextJobEmailTemplate =
  (typeof NextJobEmailTemplate)[keyof typeof NextJobEmailTemplate];

export const EmailTemplate = {
  ...AuthEmailTemplate,
  ...NextJobEmailTemplate,
  CONTACT_FORM: "contact-form",
} as const;

export type EmailTemplate = (typeof EmailTemplate)[keyof typeof EmailTemplate];

interface DigestNewMatchVariable {
  jobId: string;
  title: string;
  company: string;
  overallScore: number;
  sourceUrl: string;
  sourceName?: string;
  eligibilityUnverified?: boolean;
}

interface DigestFollowUpVariable {
  applicationId: string;
  company: string;
  roleTitle: string;
  dueAt: string | null;
  daysWaiting: number | null;
}

interface DigestUpcomingInterviewVariable {
  applicationId: string;
  company: string;
  roleTitle: string;
  scheduledAt: string | null;
}

export type EmailVariables = AuthEmailVariables & {
  [EmailTemplate.CONTACT_FORM]: {
    name: string;
    email: string;
    message: string;
  };
  [NextJobEmailTemplate.DAILY_DIGEST]: {
    newMatches: DigestNewMatchVariable[];
    followUpsDue: DigestFollowUpVariable[];
    upcomingInterviews: DigestUpcomingInterviewVariable[];
    dashboardUrl: string;
  };
  /** Links only: the welcome email never carries CV or role contents. */
  [NextJobEmailTemplate.WELCOME]: {
    roleUrl: string;
    cvUrl: string;
  };
};
