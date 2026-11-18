"use client";

import { useState } from "react";

import { candidateContactSchema } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import { Spinner } from "@workspace/ui-web/spinner";
import { toast } from "@workspace/ui-web/toast";

import type { CandidateContact } from "./types";

const PREFIX = "nextjob.career.contact";

const FIELDS = [
  { key: "phone", type: "tel", autoComplete: "tel", dir: "ltr" },
  { key: "linkedinUrl", type: "url", autoComplete: "url", dir: "ltr" },
  { key: "githubUrl", type: "url", autoComplete: "url", dir: "ltr" },
  { key: "portfolioUrl", type: "url", autoComplete: "url", dir: "ltr" },
] as const satisfies readonly {
  key: keyof CandidateContact;
  type: string;
  autoComplete: string;
  dir: "ltr";
}[];

type FieldErrors = Partial<Record<keyof CandidateContact, string>>;

const isContactKey = (value: unknown): value is keyof CandidateContact =>
  FIELDS.some(({ key }) => key === value);

interface ContactDetailsCardProps {
  readonly contact: CandidateContact;
  readonly onChanged: () => Promise<void>;
}

/**
 * Phone and profile links the extension fills into application forms.
 * Nothing is filled until the candidate enters it here.
 */
export function ContactDetailsCard({
  contact,
  onChanged,
}: ContactDetailsCardProps) {
  const { t } = useTranslation("dashboard");
  const [draft, setDraft] = useState<CandidateContact | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const filledCount = FIELDS.filter(({ key }) => contact[key]).length;

  function openEditor() {
    setErrors({});
    setFormError(null);
    setDraft({ ...contact });
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const parsed = candidateContactSchema.safeParse(draft);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (isContactKey(key)) {
          next[key] =
            key === "phone"
              ? t(`${PREFIX}.phoneError`)
              : t(`${PREFIX}.urlError`);
        }
      }
      setErrors(next);
      return;
    }

    setIsSaving(true);
    setErrors({});
    setFormError(null);
    try {
      const response = await fetch("/api/nextjob/career/contact", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        setFormError(t(`${PREFIX}.saveFailed`));
        return;
      }
      await onChanged();
      setDraft(null);
      toast.add({ title: t(`${PREFIX}.saved`), type: "success" });
    } catch {
      setFormError(t(`${PREFIX}.networkError`));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card id="contact-details">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <CardTitle className="text-base">{t(`${PREFIX}.title`)}</CardTitle>
          <CardDescription>{t(`${PREFIX}.description`)}</CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="self-start"
          onClick={openEditor}
        >
          {filledCount > 0 ? t(`${PREFIX}.edit`) : t(`${PREFIX}.add`)}
        </Button>
      </CardHeader>

      <CardContent>
        <dl className="flex flex-col gap-3 text-xs">
          {FIELDS.map(({ key }) => (
            <div key={key} className="flex flex-col gap-1">
              <dt className="text-muted-foreground">
                {t(`${PREFIX}.labels.${key}`)}
              </dt>
              <dd
                dir={contact[key] ? "ltr" : undefined}
                className="truncate text-start font-medium"
              >
                {contact[key] || t(`${PREFIX}.notSet`)}
              </dd>
            </div>
          ))}
        </dl>
      </CardContent>

      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !isSaving) setDraft(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t(`${PREFIX}.dialogTitle`)}</DialogTitle>
            <DialogDescription>{t(`${PREFIX}.dialogDesc`)}</DialogDescription>
          </DialogHeader>

          {formError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          {draft ? (
            <form
              onSubmit={handleSave}
              className="flex flex-col gap-4"
              noValidate
            >
              <FieldGroup>
                {FIELDS.map(({ key, type, autoComplete, dir }) => (
                  <Field key={key} data-invalid={Boolean(errors[key])}>
                    <FieldLabel htmlFor={`contact-${key}`}>
                      {t(`${PREFIX}.labels.${key}`)}
                    </FieldLabel>
                    <Input
                      id={`contact-${key}`}
                      type={type}
                      dir={dir}
                      autoComplete={autoComplete}
                      inputMode={type === "tel" ? "tel" : "url"}
                      value={draft[key]}
                      placeholder={t(`${PREFIX}.placeholders.${key}`)}
                      aria-invalid={Boolean(errors[key])}
                      onChange={(event) =>
                        setDraft({ ...draft, [key]: event.target.value })
                      }
                    />
                    {errors[key] ? (
                      <FieldError>{errors[key]}</FieldError>
                    ) : null}
                  </Field>
                ))}
                <FieldDescription>
                  {t(`${PREFIX}.privacyHint`)}
                </FieldDescription>
              </FieldGroup>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSaving}
                  onClick={() => setDraft(null)}
                >
                  {t(`${PREFIX}.cancel`)}
                </Button>
                <Button type="submit" disabled={isSaving}>
                  {isSaving && <Spinner data-icon="inline-start" />}
                  <span>{t(`${PREFIX}.save`)}</span>
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
