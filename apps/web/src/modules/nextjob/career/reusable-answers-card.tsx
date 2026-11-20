"use client";

import { useState } from "react";

import { REUSABLE_ANSWER_LIMITS } from "@workspace/api/schema";
import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui-web/alert-dialog";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui-web/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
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
import { Textarea } from "@workspace/ui-web/textarea";
import { toast } from "@workspace/ui-web/toast";

import type { ReusableAnswer } from "./types";

const PREFIX = "nextjob.career.answers";

/** Common application questions, offered as category suggestions. */
const CATEGORY_SUGGESTION_KEYS = [
  "workAuthorization",
  "noticePeriod",
  "salaryExpectations",
  "relocation",
  "remotePreference",
  "whyThisCompany",
] as const;

interface ReusableAnswersCardProps {
  readonly answers: readonly ReusableAnswer[];
  readonly onChanged: () => Promise<void>;
}

interface AnswerDraft {
  id?: string;
  questionCategory: string;
  questionPattern: string;
  verifiedAnswer: string;
  isApprovedForReuse: boolean;
}

const EMPTY_DRAFT: AnswerDraft = {
  questionCategory: "",
  questionPattern: "",
  verifiedAnswer: "",
  isApprovedForReuse: true,
};

/**
 * Answers the candidate has written once for recurring application
 * questions. The badge on each answer says how the extension may use it,
 * from the server-side autofill policy: fill it, suggest it for the
 * candidate to confirm (high-impact questions), or never (protected status,
 * or not approved for reuse).
 */
export function ReusableAnswersCard({
  answers,
  onChanged,
}: ReusableAnswersCardProps) {
  const { t } = useTranslation("dashboard");
  const [draft, setDraft] = useState<AnswerDraft | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ReusableAnswer | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  function openEditor(answer?: ReusableAnswer) {
    setDialogError(null);
    setDraft(
      answer
        ? {
            id: answer.id,
            questionCategory: answer.questionCategory,
            questionPattern: answer.questionPattern,
            verifiedAnswer: answer.verifiedAnswer,
            isApprovedForReuse: answer.isApprovedForReuse,
          }
        : EMPTY_DRAFT,
    );
  }

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const payload = {
      ...draft,
      questionCategory: draft.questionCategory.trim(),
      questionPattern: draft.questionPattern.trim(),
      verifiedAnswer: draft.verifiedAnswer.trim(),
    };
    if (
      !payload.questionCategory ||
      !payload.questionPattern ||
      !payload.verifiedAnswer
    ) {
      setDialogError(t(`${PREFIX}.requiredError`));
      return;
    }

    setIsSaving(true);
    setDialogError(null);
    try {
      const response = await fetch("/api/nextjob/career/answers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setDialogError(t(`${PREFIX}.saveFailed`));
        return;
      }
      await onChanged();
      setDraft(null);
      toast.add({ title: t(`${PREFIX}.saved`), type: "success" });
    } catch {
      setDialogError(t(`${PREFIX}.networkError`));
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting) return;
    setIsDeleting(true);
    try {
      const response = await fetch(
        `/api/nextjob/career/answers/${encodeURIComponent(deleting.id)}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        toast.add({ title: t(`${PREFIX}.deleteFailed`), type: "error" });
        return;
      }
      await onChanged();
      setDeleting(null);
      toast.add({ title: t(`${PREFIX}.deleted`), type: "success" });
    } catch {
      toast.add({ title: t(`${PREFIX}.networkError`), type: "error" });
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <Card id="reusable-answers">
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
          onClick={() => openEditor()}
        >
          <Icons.Plus data-icon="inline-start" />
          {t(`${PREFIX}.add`)}
        </Button>
      </CardHeader>

      <CardContent>
        {answers.length === 0 ? (
          <Empty className="border py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Icons.MessageCircle />
              </EmptyMedia>
              <EmptyTitle>{t(`${PREFIX}.emptyTitle`)}</EmptyTitle>
              <EmptyDescription>{t(`${PREFIX}.emptyDesc`)}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="divide-border flex flex-col divide-y">
            {answers.map((answer) => (
              <li key={answer.id} className="flex flex-col gap-1.5 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-col gap-1">
                    {/* dir="auto": the candidate's own text keeps its direction
                        inside either page direction. */}
                    <span dir="auto" className="text-sm font-medium">
                      {answer.questionCategory}
                    </span>
                    <AnswerReuseBadge answer={answer} />
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => openEditor(answer)}
                      aria-label={t(`${PREFIX}.editAria`, {
                        category: answer.questionCategory,
                      })}
                    >
                      <Icons.Edit />
                    </Button>
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      onClick={() => setDeleting(answer)}
                      aria-label={t(`${PREFIX}.deleteAria`, {
                        category: answer.questionCategory,
                      })}
                    >
                      <Icons.Trash />
                    </Button>
                  </div>
                </div>
                <p
                  dir="auto"
                  className="text-muted-foreground line-clamp-2 text-xs"
                >
                  {answer.questionPattern}
                </p>
                <p dir="auto" className="line-clamp-3 text-sm">
                  {answer.verifiedAnswer}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <Dialog
        open={draft !== null}
        onOpenChange={(open) => {
          if (!open && !isSaving) setDraft(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {draft?.id ? t(`${PREFIX}.editTitle`) : t(`${PREFIX}.addTitle`)}
            </DialogTitle>
            <DialogDescription>{t(`${PREFIX}.dialogDesc`)}</DialogDescription>
          </DialogHeader>

          {dialogError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{dialogError}</AlertDescription>
            </Alert>
          ) : null}

          {draft ? (
            <form onSubmit={handleSave} className="flex flex-col gap-4">
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="answer-category">
                    {t(`${PREFIX}.categoryLabel`)}
                  </FieldLabel>
                  <Input
                    id="answer-category"
                    list="answer-category-suggestions"
                    value={draft.questionCategory}
                    maxLength={REUSABLE_ANSWER_LIMITS.questionCategory}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        questionCategory: event.target.value,
                      })
                    }
                    required
                  />
                  <datalist id="answer-category-suggestions">
                    {CATEGORY_SUGGESTION_KEYS.map((key) => {
                      const suggestion = t(`${PREFIX}.suggestions.${key}`);
                      return (
                        <option
                          key={key}
                          value={suggestion}
                          aria-label={suggestion}
                        />
                      );
                    })}
                  </datalist>
                  <FieldDescription>
                    {t(`${PREFIX}.categoryHint`)}
                  </FieldDescription>
                </Field>
                <Field>
                  <FieldLabel htmlFor="answer-question">
                    {t(`${PREFIX}.questionLabel`)}
                  </FieldLabel>
                  <Textarea
                    id="answer-question"
                    rows={2}
                    value={draft.questionPattern}
                    maxLength={REUSABLE_ANSWER_LIMITS.questionPattern}
                    onChange={(event) =>
                      setDraft({
                        ...draft,
                        questionPattern: event.target.value,
                      })
                    }
                    placeholder={t(`${PREFIX}.questionPlaceholder`)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="answer-text">
                    {t(`${PREFIX}.answerLabel`)}
                  </FieldLabel>
                  <Textarea
                    id="answer-text"
                    rows={5}
                    value={draft.verifiedAnswer}
                    maxLength={REUSABLE_ANSWER_LIMITS.verifiedAnswer}
                    onChange={(event) =>
                      setDraft({ ...draft, verifiedAnswer: event.target.value })
                    }
                    required
                  />
                  <FieldDescription>
                    {t(`${PREFIX}.answerHint`)}
                  </FieldDescription>
                </Field>
                <Field orientation="horizontal">
                  <Checkbox
                    id="answer-approved"
                    checked={draft.isApprovedForReuse}
                    onCheckedChange={(checked) =>
                      setDraft({ ...draft, isApprovedForReuse: checked })
                    }
                  />
                  <FieldContent>
                    <FieldLabel htmlFor="answer-approved">
                      {t(`${PREFIX}.approvedLabel`)}
                    </FieldLabel>
                    <FieldDescription>
                      {t(`${PREFIX}.approvedHint`)}
                    </FieldDescription>
                  </FieldContent>
                </Field>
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

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t(`${PREFIX}.deleteTitle`)}</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? t(`${PREFIX}.deleteDesc`, {
                    category: deleting.questionCategory,
                  })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>
              {t(`${PREFIX}.cancel`)}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                void handleDelete();
              }}
            >
              {isDeleting && <Spinner data-icon="inline-start" />}
              <span>{t(`${PREFIX}.confirmDelete`)}</span>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function AnswerReuseBadge({ answer }: { readonly answer: ReusableAnswer }) {
  const { t } = useTranslation("dashboard");
  if (!answer.isApprovedForReuse) {
    return (
      <Badge variant="outline" className="w-fit">
        {t(`${PREFIX}.badgeNotApproved`)}
      </Badge>
    );
  }
  if (answer.autoFillMode === "automatic") {
    return (
      <Badge variant="success" className="w-fit">
        <Icons.CheckCircle2 data-icon="inline-start" />
        {t(`${PREFIX}.badgeAutoFill`)}
      </Badge>
    );
  }
  if (answer.autoFillMode === "confirm") {
    return (
      <Badge variant="outline" className="w-fit">
        <Icons.Eye data-icon="inline-start" />
        {t(`${PREFIX}.badgeConfirm`)}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="w-fit">
      <Icons.Lock data-icon="inline-start" />
      {t(`${PREFIX}.badgeSensitive`)}
    </Badge>
  );
}
