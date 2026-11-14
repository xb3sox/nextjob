"use client";

import { useState } from "react";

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
import { Switch } from "@workspace/ui-web/switch";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

import type { CareerPreferences } from "./types";

type WorkModeOptionValue = CareerPreferences["workModes"][number];
type SupportedLocale = "en" | "ar" | "es";

function resolveLocale(locale: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

interface WorkPreferencesFormProps {
  readonly preferences: CareerPreferences;
  readonly onSavePreferences: (next: CareerPreferences) => Promise<boolean>;
  readonly locale?: string;
}

const WORK_MODE_VALUES: readonly WorkModeOptionValue[] = [
  "remote",
  "hybrid",
  "on-site",
];

interface WorkPreferencesCopy {
  readonly cardTitle: string;
  readonly cardDesc: string;
  readonly edit: string;
  readonly targetRoles: string;
  readonly notSet: string;
  readonly workModes: string;
  readonly anyMode: string;
  readonly minSalary: string;
  readonly flexible: string;
  readonly locations: string;
  readonly worldwideRemote: string;
  readonly workAuth: string;
  readonly unspecified: string;
  readonly visaSponsorship: string;
  readonly required: string;
  readonly notRequired: string;
  readonly dialogTitle: string;
  readonly dialogDesc: string;
  readonly targetRolesInputLabel: string;
  readonly targetRolesPlaceholder: string;
  readonly locationsInputLabel: string;
  readonly locationsPlaceholder: string;
  readonly minSalaryInputLabel: (currency: string) => string;
  readonly preferredModesLabel: string;
  readonly authCountriesLabel: string;
  readonly authCountriesPlaceholder: string;
  readonly excludedCompaniesLabel: string;
  readonly excludedCompaniesPlaceholder: string;
  readonly requireSponsorshipLabel: string;
  readonly requireSponsorshipDesc: string;
  readonly cancel: string;
  readonly saving: string;
  readonly savePreferences: string;
  readonly invalidSalaryError: string;
  readonly selectWorkModeError: string;
  readonly saveFailedError: string;
  readonly modeLabels: Record<WorkModeOptionValue, string>;
}

const WORK_PREFS_COPY: Record<SupportedLocale, WorkPreferencesCopy> = {
  en: {
    cardTitle: "Job Preferences",
    cardDesc: "Used to filter and rank open jobs.",
    edit: "Edit",
    targetRoles: "Target Roles",
    notSet: "Not set",
    workModes: "Work Modes",
    anyMode: "Any",
    minSalary: "Min Salary",
    flexible: "Flexible",
    locations: "Locations",
    worldwideRemote: "Worldwide / Remote",
    workAuth: "Work Authorization",
    unspecified: "Unspecified",
    visaSponsorship: "Visa Sponsorship",
    required: "Required",
    notRequired: "Not required",
    dialogTitle: "Edit Job Preferences",
    dialogDesc: "Update target roles, locations, pay floor, and visa settings.",
    targetRolesInputLabel: "Target Roles (comma-separated)",
    targetRolesPlaceholder: "Staff Engineer, Founding Engineer",
    locationsInputLabel: "Locations",
    locationsPlaceholder: "United States, Remote",
    minSalaryInputLabel: (currency) => `Minimum Salary (${currency})`,
    preferredModesLabel: "Preferred Work Modes",
    authCountriesLabel: "Authorized Countries",
    authCountriesPlaceholder: "United States, Canada",
    excludedCompaniesLabel: "Excluded Companies",
    excludedCompaniesPlaceholder: "Company A, Company B",
    requireSponsorshipLabel: "Require Visa Sponsorship",
    requireSponsorshipDesc: "Filter for roles supporting visa sponsorship.",
    cancel: "Cancel",
    saving: "Saving...",
    savePreferences: "Save Preferences",
    invalidSalaryError: "Minimum salary must be 0 or higher.",
    selectWorkModeError: "Select at least one work mode.",
    saveFailedError: "Could not save preferences. Please try again.",
    modeLabels: {
      remote: "Remote",
      hybrid: "Hybrid",
      "on-site": "On-site",
      any: "Any",
    },
  },
  ar: {
    cardTitle: "تفضيلات العمل",
    cardDesc: "تُستخدم لتصفية الوظائف المتاحة وترتيب ملاءمتها.",
    edit: "تعديل",
    targetRoles: "المسميات المستهدفة",
    notSet: "غير محدد",
    workModes: "أنماط العمل",
    anyMode: "أي نمط",
    minSalary: "الحد الأدنى للراتب",
    flexible: "مرن",
    locations: "المواقع",
    worldwideRemote: "عالمياً / عن بُعد",
    workAuth: "تصريح العمل",
    unspecified: "غير محدد",
    visaSponsorship: "رعاية التأشيرة",
    required: "مطلوبة",
    notRequired: "غير مطلوبة",
    dialogTitle: "تعديل تفضيلات العمل",
    dialogDesc: "حدّث المسميات المستهدفة والمواقع والحد الأدنى للراتب والتأشيرة.",
    targetRolesInputLabel: "المسميات المستهدفة (مفصولة بفاصلة)",
    targetRolesPlaceholder: "Staff Engineer, Founding Engineer",
    locationsInputLabel: "المواقع",
    locationsPlaceholder: "السعودية، عن بُعد",
    minSalaryInputLabel: (currency) => `الحد الأدنى للراتب (${currency})`,
    preferredModesLabel: "أنماط العمل المفضلة",
    authCountriesLabel: "الدول المصرح بالعمل فيها",
    authCountriesPlaceholder: "السعودية، الإمارات",
    excludedCompaniesLabel: "الشركات المستبعدة",
    excludedCompaniesPlaceholder: "شركة أ، شركة ب",
    requireSponsorshipLabel: "يتطلب رعاية تأشيرة",
    requireSponsorshipDesc: "تصفية الوظائف التي توفر رعاية التأشيرة.",
    cancel: "إلغاء",
    saving: "جارٍ الحفظ...",
    savePreferences: "حفظ التفضيلات",
    invalidSalaryError: "يجب أن يكون الحد الأدنى للراتب 0 أو أكثر.",
    selectWorkModeError: "اختر نمط عمل واحداً على الأقل.",
    saveFailedError: "تعذر حفظ التفضيلات. يرجى المحاولة مجدداً.",
    modeLabels: {
      remote: "عن بُعد",
      hybrid: "هجين",
      "on-site": "حضوري",
      any: "أي نمط",
    },
  },
  es: {
    cardTitle: "Preferencias laborales",
    cardDesc: "Se usan para filtrar y ordenar vacantes disponibles.",
    edit: "Editar",
    targetRoles: "Puestos objetivo",
    notSet: "Sin definir",
    workModes: "Modalidades",
    anyMode: "Cualquiera",
    minSalary: "Salario mínimo",
    flexible: "Flexible",
    locations: "Ubicaciones",
    worldwideRemote: "Global / Remoto",
    workAuth: "Autorización laboral",
    unspecified: "Sin especificar",
    visaSponsorship: "Patrocinio de visa",
    required: "Requerido",
    notRequired: "No requerido",
    dialogTitle: "Editar preferencias laborales",
    dialogDesc:
      "Actualiza puestos objetivo, ubicaciones, salario mínimo y requisitos de visa.",
    targetRolesInputLabel: "Puestos objetivo (separados por comas)",
    targetRolesPlaceholder: "Staff Engineer, Founding Engineer",
    locationsInputLabel: "Ubicaciones",
    locationsPlaceholder: "España, Remoto",
    minSalaryInputLabel: (currency) => `Salario mínimo (${currency})`,
    preferredModesLabel: "Modalidades preferidas",
    authCountriesLabel: "Países autorizados",
    authCountriesPlaceholder: "España, Estados Unidos",
    excludedCompaniesLabel: "Empresas excluidas",
    excludedCompaniesPlaceholder: "Empresa A, Empresa B",
    requireSponsorshipLabel: "Requiere patrocinio de visa",
    requireSponsorshipDesc:
      "Filtrar por puestos que ofrezcan patrocinio de visa.",
    cancel: "Cancelar",
    saving: "Guardando...",
    savePreferences: "Guardar preferencias",
    invalidSalaryError: "El salario mínimo debe ser igual o mayor a 0.",
    selectWorkModeError: "Selecciona al menos una modalidad de trabajo.",
    saveFailedError: "No se pudieron guardar las preferencias.",
    modeLabels: {
      remote: "Remoto",
      hybrid: "Híbrido",
      "on-site": "Presencial",
      any: "Cualquiera",
    },
  },
};

export function WorkPreferencesForm({
  preferences,
  onSavePreferences,
  locale = "en",
}: WorkPreferencesFormProps) {
  const copy = WORK_PREFS_COPY[resolveLocale(locale)];
  const [isOpen, setIsOpen] = useState(false);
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

  function handleOpen() {
    setTargetRolesInput(preferences.targetRoles.join(", "));
    setLocationsInput(preferences.locations.join(", "));
    setMinSalaryInput(
      preferences.minSalary !== null ? String(preferences.minSalary) : "",
    );
    setExcludedInput(preferences.excludedCompanies.join(", "));
    setAuthCountriesInput(preferences.workAuthorizationCountries.join(", "));
    setWorkModes(preferences.workModes);
    setRequiresSponsorship(preferences.requiresSponsorship);
    setDialogError(null);
    setIsOpen(true);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setDialogError(null);

    const trimmedSalary = minSalaryInput.trim();
    let parsedMinSalary: number | null = null;
    if (trimmedSalary.length > 0) {
      const candidate = Number(trimmedSalary);
      if (!Number.isFinite(candidate) || candidate < 0) {
        setDialogError(copy.invalidSalaryError);
        return;
      }
      parsedMinSalary = Math.round(candidate);
    }

    if (workModes.length === 0) {
      setDialogError(copy.selectWorkModeError);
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
        setDialogError(copy.saveFailedError);
      }
    } catch {
      setDialogError(copy.saveFailedError);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
          <div className="flex flex-col gap-1">
            <CardTitle className="text-base">{copy.cardTitle}</CardTitle>
            <CardDescription>{copy.cardDesc}</CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleOpen}
          >
            {copy.edit}
          </Button>
        </CardHeader>

        <CardContent>
          <dl className="flex flex-col gap-3 text-xs">
            <div className="flex flex-col gap-1">
              <dt className="text-muted-foreground font-medium">
                {copy.targetRoles}
              </dt>
              <dd className="flex flex-wrap gap-1.5">
                {preferences.targetRoles.length > 0 ? (
                  preferences.targetRoles.map((role) => (
                    <Badge key={role} variant="secondary">
                      {role}
                    </Badge>
                  ))
                ) : (
                  <span className="text-muted-foreground">{copy.notSet}</span>
                )}
              </dd>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {copy.workModes}
                </dt>
                <dd className="font-medium">
                  {preferences.workModes
                    .map((mode) => copy.modeLabels[mode])
                    .join(", ") || copy.anyMode}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {copy.minSalary}
                </dt>
                <dd className="font-medium tabular-nums">
                  {preferences.minSalary !== null
                    ? `${preferences.currency} ${preferences.minSalary.toLocaleString()}`
                    : copy.flexible}
                </dd>
              </div>
            </div>

            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground font-medium">
                {copy.locations}
              </dt>
              <dd>
                {preferences.locations.join(", ") || copy.worldwideRemote}
              </dd>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {copy.workAuth}
                </dt>
                <dd>
                  {preferences.workAuthorizationCountries.join(", ") ||
                    copy.unspecified}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground font-medium">
                  {copy.visaSponsorship}
                </dt>
                <dd>
                  {preferences.requiresSponsorship
                    ? copy.required
                    : copy.notRequired}
                </dd>
              </div>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground font-medium">
                {copy.excludedCompaniesLabel}
              </dt>
              <dd>
                {preferences.excludedCompanies.join(", ") || copy.unspecified}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{copy.dialogTitle}</DialogTitle>
            <DialogDescription>{copy.dialogDesc}</DialogDescription>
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
                  {copy.targetRolesInputLabel}
                </FieldLabel>
                <Input
                  id="pref-target-roles"
                  value={targetRolesInput}
                  onChange={(event) => setTargetRolesInput(event.target.value)}
                  placeholder={copy.targetRolesPlaceholder}
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pref-locations">
                    {copy.locationsInputLabel}
                  </FieldLabel>
                  <Input
                    id="pref-locations"
                    value={locationsInput}
                    onChange={(event) => setLocationsInput(event.target.value)}
                    placeholder={copy.locationsPlaceholder}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pref-min-salary">
                    {copy.minSalaryInputLabel(preferences.currency)}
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
                <FieldLabel>{copy.preferredModesLabel}</FieldLabel>
                <ToggleGroup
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
                      {copy.modeLabels[mode]}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="pref-auth-countries">
                    {copy.authCountriesLabel}
                  </FieldLabel>
                  <Input
                    id="pref-auth-countries"
                    value={authCountriesInput}
                    onChange={(event) =>
                      setAuthCountriesInput(event.target.value)
                    }
                    placeholder={copy.authCountriesPlaceholder}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="pref-excluded">
                    {copy.excludedCompaniesLabel}
                  </FieldLabel>
                  <Input
                    id="pref-excluded"
                    value={excludedInput}
                    onChange={(event) => setExcludedInput(event.target.value)}
                    placeholder={copy.excludedCompaniesPlaceholder}
                  />
                </Field>
              </div>

              <Field
                orientation="horizontal"
                className="justify-between rounded-lg border p-3"
              >
                <FieldContent>
                  <FieldLabel htmlFor="pref-sponsorship">
                    {copy.requireSponsorshipLabel}
                  </FieldLabel>
                  <FieldDescription>
                    {copy.requireSponsorshipDesc}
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
                {copy.cancel}
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? copy.saving : copy.savePreferences}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
