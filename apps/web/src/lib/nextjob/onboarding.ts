export type OnboardingStepId =
  | "import"
  | "review"
  | "preferences"
  | "application";

/** Whether each onboarding step is done, built on the server. */
export type OnboardingProgress = Readonly<Record<OnboardingStepId, boolean>>;

/** The fields of the TODAY dashboard the checklist reads. */
interface TodaySignals {
  readonly metrics: { readonly claimsNeedingVerificationCount: number };
  readonly applications: readonly unknown[];
  readonly preferences: { readonly targetRoles: readonly string[] };
}

/** The fields of the career workspace the checklist reads. */
interface CareerSignals {
  readonly evidence: readonly unknown[];
  readonly claims: readonly { readonly verificationStatus: string }[];
}

/**
 * Signal mapping (getTodayDashboardForUser and getCareerWorkspace):
 * - import: career evidence exists; only career-history imports create it.
 * - review: no claim waits for verification and at least one is verified.
 * - preferences: at least one target role.
 * - application: at least one application.
 */
export const getOnboardingProgress = (
  today: TodaySignals,
  career: CareerSignals,
): OnboardingProgress => ({
  import: career.evidence.length > 0,
  review:
    today.metrics.claimsNeedingVerificationCount === 0 &&
    career.claims.some((claim) => claim.verificationStatus === "verified"),
  preferences: today.preferences.targetRoles.length > 0,
  application: today.applications.length > 0,
});
