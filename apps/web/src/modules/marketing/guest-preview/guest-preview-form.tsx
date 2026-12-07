"use client";

import { useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { cn } from "@workspace/ui";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui-web/card";
import { Checkbox } from "@workspace/ui-web/checkbox";
import { Icons } from "@workspace/ui-web/icons";
import { Label } from "@workspace/ui-web/label";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";

import { pathsConfig } from "~/config/paths";
import {
  clearGuestHandoff,
  getHandoffStorage,
  readGuestHandoff,
  saveGuestHandoff,
} from "~/lib/guest-handoff";
import { TurboLink } from "~/modules/common/turbo-link";
import { Section } from "~/modules/marketing/layout/section";

const PREFIX = "guestPreview";

interface GuestPreviewResponse {
  readonly matchedKeywords: string[];
  readonly missingKeywords: string[];
  readonly matchPct: number;
  readonly provenBullets: string[];
}

type PreviewError = "error" | "rateLimited";

interface PreviewedPair {
  readonly jobDescription: string;
  readonly resumeText: string;
}

// Signup lands on the career page, where the kept draft is offered. Only a
// path is in the URL; the draft itself stays in this browser's storage.
const REGISTER_WITH_HANDOFF = `${pathsConfig.auth.register}?${new URLSearchParams(
  { redirectTo: pathsConfig.dashboard.user.career },
).toString()}`;

export const GuestPreviewForm = () => {
  const { t } = useTranslation("marketing");
  const [jobDescription, setJobDescription] = useState("");
  const [resumeText, setResumeText] = useState("");
  const [result, setResult] = useState<GuestPreviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<PreviewError | null>(null);
  // The exact pair the shown result was computed from; later edits to the
  // fields do not change what is carried through signup.
  const [previewed, setPreviewed] = useState<PreviewedPair | null>(null);
  const [keepForSignup, setKeepForSignup] = useState(false);

  // Reading purges a draft older than 24 hours from this device.
  useEffect(() => {
    const storage = getHandoffStorage();
    if (storage) readGuestHandoff(storage);
  }, []);

  const bothFilled =
    jobDescription.trim().length >= 50 && resumeText.trim().length >= 50;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!bothFilled || isLoading) return;
    setIsLoading(true);
    setError(null);
    const pair: PreviewedPair = {
      jobDescription: jobDescription.trim(),
      resumeText: resumeText.trim(),
    };
    try {
      const response = await fetch("/api/nextjob/guest/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(pair),
      });
      if (response.status === 429) {
        setError("rateLimited");
        return;
      }
      if (!response.ok) {
        setError("error");
        return;
      }
      setResult((await response.json()) as GuestPreviewResponse);
      setPreviewed(pair);
    } catch {
      setError("error");
    } finally {
      setIsLoading(false);
    }
  }

  function handleReset() {
    setResult(null);
    setPreviewed(null);
    setError(null);
    setJobDescription("");
    setResumeText("");
  }

  // Withdrawing the opt-in removes a kept draft at once, whatever route the
  // guest then takes to sign up.
  function handleKeepChange(checked: boolean) {
    setKeepForSignup(checked);
    const storage = getHandoffStorage();
    if (!checked && storage) clearGuestHandoff(storage);
  }

  // Opt-in only: without it any earlier draft is removed, so nothing
  // personal is carried into the account by default.
  function handleStartSignup() {
    const storage = getHandoffStorage();
    if (!storage) return;
    if (keepForSignup && previewed) {
      saveGuestHandoff(storage, previewed);
    } else {
      clearGuestHandoff(storage);
    }
  }

  return (
    <Section className="items-start!">
      <Card className="w-full">
        <CardHeader>
          <CardTitle className="text-lg">{t(`${PREFIX}.stepJob`)}</CardTitle>
          <CardDescription>{t(`${PREFIX}.privacyNote`)}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-6">
            <div className="flex flex-col gap-2">
              <Label htmlFor="guest-preview-job" className="sr-only">
                {t(`${PREFIX}.stepJobAria`)}
              </Label>
              <Textarea
                id="guest-preview-job"
                aria-label={t(`${PREFIX}.stepJobAria`)}
                rows={7}
                value={jobDescription}
                onChange={(event) => setJobDescription(event.target.value)}
                placeholder={t(`${PREFIX}.jobPlaceholder`)}
              />
            </div>

            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{t(`${PREFIX}.stepResume`)}</p>
              <Label htmlFor="guest-preview-resume" className="sr-only">
                {t(`${PREFIX}.stepResumeAria`)}
              </Label>
              <Textarea
                id="guest-preview-resume"
                aria-label={t(`${PREFIX}.stepResumeAria`)}
                rows={7}
                value={resumeText}
                onChange={(event) => setResumeText(event.target.value)}
                placeholder={t(`${PREFIX}.resumePlaceholder`)}
              />
            </div>

            {error ? (
              <Alert variant="destructive" role="alert">
                <Icons.AlertCircle />
                <AlertDescription>{t(`${PREFIX}.${error}`)}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!bothFilled || isLoading}>
                {isLoading && <Spinner data-icon="inline-start" />}
                <span>
                  {isLoading
                    ? t(`${PREFIX}.analyzing`)
                    : t(`${PREFIX}.analyze`)}
                </span>
              </Button>
              {result ? (
                <Button type="button" variant="ghost" onClick={handleReset}>
                  {t(`${PREFIX}.another`)}
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      {result ? (
        <Card className="mt-8 w-full">
          <CardHeader>
            <CardTitle className="text-lg">
              {t(`${PREFIX}.resultTitle`)}
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-4">
              <div
                className={cn(
                  "grid size-20 shrink-0 place-items-center rounded-full border-2",
                  result.matchPct >= 60
                    ? "border-success text-success"
                    : "border-destructive text-destructive",
                )}
                role="img"
                aria-label={`${result.matchPct}%`}
              >
                <span className="text-xl font-semibold tabular-nums">
                  {result.matchPct}%
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-muted-foreground text-sm">
                  {t(`${PREFIX}.matchLabel`)}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.matchedKeywords.length > 0 ? (
                    result.matchedKeywords.map((keyword) => (
                      <Badge key={keyword} variant="success">
                        {keyword}
                      </Badge>
                    ))
                  ) : (
                    <Badge variant="outline">—</Badge>
                  )}
                </div>
              </div>
            </div>

            <div>
              <p className="text-destructive text-sm font-medium">
                {t(`${PREFIX}.missing`)}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {result.missingKeywords.length > 0 ? (
                  result.missingKeywords.map((keyword) => (
                    <Badge key={keyword} variant="destructive">
                      {keyword}
                    </Badge>
                  ))
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {t(`${PREFIX}.noMissing`)}
                  </p>
                )}
              </div>
            </div>

            {result.provenBullets.length > 0 ? (
              <div>
                <p className="text-sm font-medium">
                  {t(`${PREFIX}.bulletsTitle`)}
                </p>
                <ul className="mt-2 flex flex-col gap-2">
                  {result.provenBullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="border-border flex items-start gap-2.5 border-b border-dashed pb-2 text-[15px] leading-snug"
                    >
                      <Icons.Check className="text-success mt-0.5 size-4 shrink-0" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-muted-foreground mt-3 font-mono text-xs">
                  {t(`${PREFIX}.bulletsNote`)}
                </p>
              </div>
            ) : null}

            <div className="border-border border-t border-dashed pt-5">
              <p className="text-base font-semibold">
                {t(`${PREFIX}.ctaTitle`)}
              </p>
              <p className="text-muted-foreground mt-1 max-w-[52ch] text-sm">
                {t(`${PREFIX}.ctaDescription`)}
              </p>
              <div className="mt-4 flex items-start gap-2.5">
                <Checkbox
                  id="guest-preview-keep"
                  checked={keepForSignup}
                  onCheckedChange={handleKeepChange}
                  aria-describedby="guest-preview-keep-hint"
                />
                <div className="flex flex-col gap-1">
                  <Label htmlFor="guest-preview-keep">
                    {t(`${PREFIX}.keepLabel`)}
                  </Label>
                  <p
                    id="guest-preview-keep-hint"
                    className="text-muted-foreground text-xs"
                  >
                    {t(`${PREFIX}.keepHint`)}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                className="mt-4"
                onClick={handleStartSignup}
                nativeButton={false}
                render={
                  <TurboLink
                    href={
                      keepForSignup
                        ? REGISTER_WITH_HANDOFF
                        : pathsConfig.auth.register
                    }
                  />
                }
              >
                {t(`${PREFIX}.ctaButton`)}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </Section>
  );
};
