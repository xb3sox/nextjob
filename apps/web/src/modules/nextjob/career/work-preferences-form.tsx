"use client";

import { useState } from "react";

import { useTranslation } from "@workspace/i18n";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { Switch } from "@workspace/ui-web/switch";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

import type { CareerPreferences } from "./types";

type WorkModeOptionValue = CareerPreferences["workModes"][number];

interface WorkPreferencesFormProps {
  readonly preferences: CareerPreferences;
  readonly onSavePreferences: (next: CareerPreferences) => Promise<boolean>;
  readonly onResetPreferences: () => Promise<CareerPreferences | null>;
}

const WORK_MODE_VALUES: readonly WorkModeOptionValue[] = [
  "remote",
  "hybrid",
  "on-site",
];

const PREFS_PREFIX = "nextjob.career.preferences";

export function WorkPreferencesForm({
  preferences,
  onSavePreferences,
  onResetPreferences,
}: WorkPreferencesFormProps) {
  const { t, i18n } = useTranslation("dashboard");
  const [isOpen, setIsOpen] = useState(false);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [targetRolesInput, setTargetRolesInput] = useState(
    preferences.targetRoles.join(", "),
  );
  const [locationsInput, setLocationsInput] = useState(
    preferences.locations.join(", "),
  );
  const [minSalaryInput, setMinSalaryInput] = useState(
    preferences.minSalary !== null ? String(preferences.minSalary) : "",
  );
  const [excludedInput, setExcludedInput] = useState(
    preferences.excludedCompanies.join(", "),
  );
  const [authCountriesInput, setAuthCountriesInput] = useState(
    preferences.workAuthorizationCountries.join(", "),
  );
  const [workModes, setWorkModes] = useState<CareerPreferences["workModes"]>(
    preferences.workModes,
  );
  const [requiresSponsorship, setRequiresSponsorship] = useState(
    preferences.requiresSponsorship,
  );
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function handleDialogOpenChange(open: boolean) {
    if (!open) {
      setDialogError(null);
    }
    setIsOpen(open);
  }

  function handleResetDialogOpenChange(open: boolean) {
    if (!open) {
      setResetError(null);
    }
    setIsResetOpen(open);
  }

  function applyPreferencesToLocalState(next: CareerPreferences) {
    setTargetRolesInput(next.targetRoles.join(", "));
    setLocationsInput(next.locations.join(", "));
    setMinSalaryInput(next.minSalary !== null ? String(next.minSalary) : "");
    setExcludedInput(next.excludedCompanies.join(", "));
    setAuthCountriesInput(next.workAuthorizationCountries.join(", "));
    setWorkModes(next.workModes);
    setRequiresSponsorship(next.requiresSponsorship);
  }

  function handleOpen() {
    applyPreferencesToLocalState(preferences);
    setDialogError(null);
    setIsOpen(true);
  }

  async function handleResetConfirm() {
    if (isResetting) return;
    setResetError(null);
    setIsResetting(true);
    try {
      const next = await onResetPreferences();
      if (next) {
        applyPreferencesToLocalState(next);
        setIsResetOpen(false);
      } else {
        setResetError(t(`${PREFS_PREFIX}.resetFailedError`));
      }
    } catch {
      setResetError(t(`${PREFS_PREFIX}.resetFailedError`));
    } finally {
      setIsResetting(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDialogError(null);

    const trimmedSalary = minSalaryInput.trim();
    let parsedMinSalary: number | null = null;
    if (trimmedSalary.length > 0) {
      const candidate = Number(trimmedSalary);
      if (!Number.isFinite(candidate) || candidate < 0) {
        setDialogError(t(`${PREFS_PREFIX}.invalidSalaryError`));
        return;
      }
      parsedMinSalary = Math.round(candidate);
    }

    if (workModes.length === 0) {
      setDialogError(t(`${PREFS_PREFIX}.selectWorkModeError`));
      return;
    }

    setIsSaving(true);
    try {
      const ok = await onSavePreferences({
        ...preferences,
        targetRoles: targetRolesInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        locations: locationsInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        minSalary: parsedMinSalary,
        excludedCompanies: excludedInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        workAuthorizationCountries: authCountriesInput
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        workModes,
        requiresSponsorship,
      });
      if (ok) {
        setIsOpen(false);
      } else {
        setDialogError(t(`${PREFS_PREFIX}.saveFailedError`));
      }
    } catch {
      setDialogError(t(`${PREFS_PREFIX}.saveFailedError`));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      {/* Anchor target for the onboarding checklist "Set your work
          preferences" step (linked as /dashboard/career#work-preferences). */}
      <Card id="work-preferences">
        <CardHeader className="flex flex-row items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-base">
              {t(`${PREFS_PREFIX}.cardTitle`)}
            </CardTitle>
            <CardDescription>{t(`${PREFS_PREFIX}.cardDesc`)}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => handleResetDialogOpenChange(true)}
            >
              <Icons.Undo2 data-icon="inline-start" />
              <span>{t(`${PREFS_PREFIX}.resetToDefaults`)}</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleOpen}
            >
              {t(`${PREFS_PREFIX}.edit`)}
            </Button>
          </div>
        </CardHeader>

        <CardContent>
          <dl className="flex flex-col gap-3 text-xs">
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground font-medium">
                {t(`${PREFS_PREFIX}.targetRoles`)}
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {preferences.targetRoles.length > 0 ? (
                  preferences.targetRoles.map((role) => (
                    <Badge key={role} variant="secondary">
                      {role}
                    </Badge>
                  ))
                ) : (
                  <span className="text-muted-foreground">
                    {t(`${PREFS_PREFIX}.notSet`)}
                  </span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {t(`${PREFS_PREFIX}.workModes`)}
                </dt>
                <dd className="font-medium">
                  {preferences.workModes
                    .map((mode) => t(`nextjob.dashboard.workMode.${mode}`))
                    .join(", ") || t(`${PREFS_PREFIX}.anyMode`)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {t(`${PREFS_PREFIX}.minSalary`)}
                </dt>
                <dd className="font-medium tabular-nums">
                  {preferences.minSalary !== null
                    ? `${preferences.currency} ${preferences.minSalary.toLocaleString(i18n.language)}`
                    : t(`${PREFS_PREFIX}.flexible`)}
                </dd>
              </div>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground font-medium">
                {t(`${PREFS_PREFIX}.locations`)}
              </dt>
              <dd>
                {preferences.locations.join(", ") ||
                  t(`${PREFS_PREFIX}.worldwideRemote`)}
              </dd>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {t(`${PREFS_PREFIX}.workAuth`)}
                </dt>
                <dd>
                  {preferences.workAuthorizationCountries.join(", ") ||
                    t(`${PREFS_PREFIX}.unspecified`)}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {t(`${PREFS_PREFIX}.visaSponsorship`)}
                </dt>
                <dd>
                  {preferences.requiresSponsorship
                    ? t(`${PREFS_PREFIX}.required`)
                    : t(`${PREFS_PREFIX}.notRequired`)}
                </dd>
              </div>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground font-medium">
                {t(`${PREFS_PREFIX}.excludedCompaniesLabel`)}
              </dt>
              <dd>
                {preferences.excludedCompanies.join(", ") ||
                  t(`${PREFS_PREFIX}.unspecified`)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t(`${PREFS_PREFIX}.dialogTitle`)}</DialogTitle>
            <DialogDescription>
              {t(`${PREFS_PREFIX}.dialogDesc`)}
            </DialogDescription>
          </DialogHeader>

          {dialogError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{dialogError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="pref-target-roles">
                  {t(`${PREFS_PREFIX}.targetRolesInputLabel`)}
                </FieldLabel>
                <Input
                  id="pref-target-roles"
                  value={targetRolesInput}
                  onChange={(event) => setTargetRolesInput(event.target.value)}
                  placeholder={t(`${PREFS_PREFIX}.targetRolesPlaceholder`)}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pref-locations">
                    {t(`${PREFS_PREFIX}.locationsInputLabel`)}
                  </FieldLabel>
                  <Input
                    id="pref-locations"
                    value={locationsInput}
                    onChange={(event) => setLocationsInput(event.target.value)}
                    placeholder={t(`${PREFS_PREFIX}.locationsPlaceholder`)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pref-min-salary">
                    {t(`${PREFS_PREFIX}.minSalaryInputLabel`, {
                      currency: preferences.currency,
                    })}
                  </FieldLabel>
                  <Input
                    id="pref-min-salary"
                    type="number"
                    min={0}
                    value={minSalaryInput}
                    onChange={(event) => setMinSalaryInput(event.target.value)}
                    placeholder="160000"
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel>
                  {t(`${PREFS_PREFIX}.preferredModesLabel`)}
                </FieldLabel>
                <ToggleGroup
                  role="group"
                  aria-label={t(`${PREFS_PREFIX}.preferredModesLabel`)}
                  variant="outline"
                  size="sm"
                  multiple
                  value={workModes}
                  onValueChange={(values) => {
                    const nextModes = WORK_MODE_VALUES.filter((mode) =>
                      values.includes(mode),
                    );
                    setWorkModes(nextModes);
                    if (nextModes.length > 0 && dialogError) {
                      setDialogError(null);
                    }
                  }}
                >
                  {WORK_MODE_VALUES.map((mode) => (
                    <ToggleGroupItem key={mode} value={mode}>
                      {t(`nextjob.dashboard.workMode.${mode}`)}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pref-auth-countries">
                    {t(`${PREFS_PREFIX}.authCountriesLabel`)}
                  </FieldLabel>
                  <Input
                    id="pref-auth-countries"
                    value={authCountriesInput}
                    onChange={(event) =>
                      setAuthCountriesInput(event.target.value)
                    }
                    placeholder={t(`${PREFS_PREFIX}.authCountriesPlaceholder`)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pref-excluded">
                    {t(`${PREFS_PREFIX}.excludedCompaniesLabel`)}
                  </FieldLabel>
                  <Input
                    id="pref-excluded"
                    value={excludedInput}
                    onChange={(event) => setExcludedInput(event.target.value)}
                    placeholder={t(
                      `${PREFS_PREFIX}.excludedCompaniesPlaceholder`,
                    )}
                  />
                </Field>
              </div>

              <Field
                orientation="horizontal"
                className="justify-between rounded-lg border p-3"
              >
                <FieldContent>
                  <FieldLabel htmlFor="pref-sponsorship">
                    {t(`${PREFS_PREFIX}.requireSponsorshipLabel`)}
                  </FieldLabel>
                  <FieldDescription>
                    {t(`${PREFS_PREFIX}.requireSponsorshipDesc`)}
                  </FieldDescription>
                </FieldContent>
                <Switch
                  id="pref-sponsorship"
                  checked={requiresSponsorship}
                  onCheckedChange={setRequiresSponsorship}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDialogOpenChange(false)}
              >
                {t(`${PREFS_PREFIX}.cancel`)}
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving && <Spinner data-icon="inline-start" />}
                <span>
                  {isSaving
                    ? t(`${PREFS_PREFIX}.saving`)
                    : t(`${PREFS_PREFIX}.savePreferences`)}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isResetOpen} onOpenChange={handleResetDialogOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`${PREFS_PREFIX}.resetDialogTitle`)}</DialogTitle>
            <DialogDescription>
              {t(`${PREFS_PREFIX}.resetDialogDesc`)}
            </DialogDescription>
          </DialogHeader>

          {resetError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{resetError}</AlertDescription>
            </Alert>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isResetting}
              onClick={() => handleResetDialogOpenChange(false)}
            >
              {t(`${PREFS_PREFIX}.cancel`)}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isResetting}
              onClick={() => void handleResetConfirm()}
            >
              {isResetting && <Spinner data-icon="inline-start" />}
              <span>
                {isResetting
                  ? t(`${PREFS_PREFIX}.resetting`)
                  : t(`${PREFS_PREFIX}.resetToDefaults`)}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
