"use client";

import { useState } from "react";

import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
import { Card, CardContent } from "@workspace/ui-web/card";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@workspace/ui-web/code-block";
import { Icons } from "@workspace/ui-web/icons";
import { Textarea } from "@workspace/ui-web/textarea";
import { Toggle } from "@workspace/ui-web/toggle";
import {
  Trace,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

export interface VisualDiffStatement {
  id: string;
  originalText: string;
  proposedText: string;
  status: "verified" | "edited" | "rejected" | "accepted" | "pending";
  sourceClaimIds: string[];
  explanation?: string;
  keywordsAdded?: string[];
}

export interface VisualDiffViewerProps {
  readonly statements: VisualDiffStatement[];
  readonly onEditStatement?: (id: string, newText: string) => void;
  readonly onRejectStatement?: (id: string) => void;
  readonly onAcceptStatement?: (id: string) => void;
  readonly isReadOnly?: boolean;
  readonly locale?: string;
}

type SupportedLocale = "en" | "ar" | "es";

interface VisualDiffCopy {
  readonly heading: string;
  readonly hideOriginal: string;
  readonly compareOriginal: string;
  readonly customDiff: string;
  readonly originalToTailored: string;
  readonly copy: string;
  readonly copied: string;
  readonly edit: string;
  readonly reject: string;
  readonly restore: string;
  readonly cancel: string;
  readonly save: string;
  readonly statusEdited: string;
  readonly statusRejected: string;
  readonly editBulletPrefix: string;
}

const VISUAL_DIFF_COPY: Record<SupportedLocale, VisualDiffCopy> = {
  en: {
    heading: "Tailored Resume",
    hideOriginal: "Hide original",
    compareOriginal: "Compare original",
    customDiff: "Custom Tailored Diff",
    originalToTailored: "Original → Tailored Diff",
    copy: "Copy",
    copied: "Copied",
    edit: "Edit",
    reject: "Reject",
    restore: "Restore",
    cancel: "Cancel",
    save: "Save",
    statusEdited: "Edited",
    statusRejected: "Rejected",
    editBulletPrefix: "Edit bullet",
  },
  ar: {
    heading: "السيرة المخصصة",
    hideOriginal: "إخفاء الأصل",
    compareOriginal: "مقارنة بالأصل",
    customDiff: "تعديل مخصص على السطر",
    originalToTailored: "الأصل ← الصياغة المخصصة",
    copy: "نسخ",
    copied: "تم النسخ",
    edit: "تعديل",
    reject: "رفض",
    restore: "استعادة",
    cancel: "إلغاء",
    save: "حفظ",
    statusEdited: "معدّل",
    statusRejected: "مرفوض",
    editBulletPrefix: "تعديل البند",
  },
  es: {
    heading: "Currículum adaptado",
    hideOriginal: "Ocultar original",
    compareOriginal: "Comparar original",
    customDiff: "Diferencia personalizada",
    originalToTailored: "Original → Adaptado",
    copy: "Copiar",
    copied: "Copiado",
    edit: "Editar",
    reject: "Rechazar",
    restore: "Restaurar",
    cancel: "Cancelar",
    save: "Guardar",
    statusEdited: "Editado",
    statusRejected: "Rechazado",
    editBulletPrefix: "Editar punto",
  },
};

function resolveLocale(locale?: string): SupportedLocale {
  if (locale === "ar" || locale === "es") return locale;
  return "en";
}

function computeAddedWords(original: string, proposed: string): string[] {
  const origWords = new Set(
    original
      .toLowerCase()
      .split(/\s+/)
      .map((word) => word.replace(/[^\p{L}\p{N}]/gu, "")),
  );

  const added: string[] = [];
  for (const word of proposed.split(/\s+/)) {
    const clean = word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (clean.length > 2 && !origWords.has(clean)) {
      added.push(word);
    }
  }
  return added;
}

export const VisualDiffViewer = ({
  statements,
  onEditStatement,
  onRejectStatement,
  onAcceptStatement,
  isReadOnly = false,
  locale = "en",
}: VisualDiffViewerProps) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [showOriginalDiff, setShowOriginalDiff] = useState(false);
  const copy = VISUAL_DIFF_COPY[resolveLocale(locale)];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{copy.heading}</span>
        <Toggle
          size="sm"
          variant="outline"
          pressed={showOriginalDiff}
          onPressedChange={setShowOriginalDiff}
        >
          {showOriginalDiff ? copy.hideOriginal : copy.compareOriginal}
        </Toggle>
      </div>

      <Card>
        <CardContent className="divide-y p-0">
          {statements.map((stmt, idx) => {
            const added = showOriginalDiff
              ? computeAddedWords(stmt.originalText, stmt.proposedText)
              : [];
            const isEditing = editingId === stmt.id;
            const handleStartEdit = () => {
              setEditingId(stmt.id);
              setDraftText(stmt.proposedText);
            };
            const handleCancelEdit = () => {
              setEditingId(null);
              setDraftText("");
            };
            const handleSaveEdit = () => {
              const cleaned = draftText.trim();
              if (cleaned && onEditStatement) {
                onEditStatement(stmt.id, cleaned);
              }
              handleCancelEdit();
            };

            return (
              <div key={stmt.id} className="flex flex-col gap-3 p-4">
                {(stmt.status === "edited" || stmt.status === "rejected") && (
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        stmt.status === "rejected" ? "destructive" : "secondary"
                      }
                      className="text-xs"
                    >
                      {stmt.status === "rejected"
                        ? copy.statusRejected
                        : copy.statusEdited}
                    </Badge>
                  </div>
                )}
                {showOriginalDiff ? (
                  <>
                    {isEditing ? (
                      <div className="flex flex-col gap-3">
                        <CodeBlock size="sm" className="bg-muted/25">
                          <CodeBlockContent
                            wrap
                            dir="auto"
                            className="py-2 text-xs"
                          >
                            <CodeBlockLine variant="removed">
                              {stmt.originalText}
                            </CodeBlockLine>
                          </CodeBlockContent>
                        </CodeBlock>
                        <StatementEditor
                          index={idx}
                          value={draftText}
                          onChange={setDraftText}
                          onCancel={handleCancelEdit}
                          onSave={handleSaveEdit}
                          textareaClassName="bg-background text-xs leading-relaxed"
                          ariaLabelPrefix={copy.editBulletPrefix}
                          cancelLabel={copy.cancel}
                          saveLabel={copy.save}
                        />
                      </div>
                    ) : (
                      <CodeBlock size="sm" className="bg-muted/25">
                        <CodeBlockHeader className="border-b pb-2">
                          <CodeBlockTitle className="text-xs">
                            {stmt.status === "edited"
                              ? copy.customDiff
                              : copy.originalToTailored}
                          </CodeBlockTitle>
                          <CodeBlockActions>
                            <CodeBlockCopyButton
                              value={stmt.proposedText}
                              copyLabel={copy.copy}
                              copiedLabel={copy.copied}
                            />
                          </CodeBlockActions>
                        </CodeBlockHeader>
                        <CodeBlockContent
                          wrap
                          dir="auto"
                          className="py-2.5 text-xs"
                        >
                          <CodeBlockLine variant="removed">
                            {stmt.originalText}
                          </CodeBlockLine>
                          <CodeBlockLine variant="added">
                            {stmt.proposedText}
                          </CodeBlockLine>
                        </CodeBlockContent>
                      </CodeBlock>
                    )}

                    {added.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {added.slice(0, 5).map((kw, kIdx) => (
                          <Badge key={`${kw}-${kIdx}`} variant="secondary">
                            +{kw}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </>
                ) : isEditing ? (
                  <StatementEditor
                    index={idx}
                    value={draftText}
                    onChange={setDraftText}
                    onCancel={handleCancelEdit}
                    onSave={handleSaveEdit}
                    textareaClassName="text-sm leading-relaxed"
                    ariaLabelPrefix={copy.editBulletPrefix}
                    cancelLabel={copy.cancel}
                    saveLabel={copy.save}
                  />
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-foreground text-sm leading-relaxed">
                      {stmt.proposedText}
                    </p>
                    {!isReadOnly && (
                      <StatementActions
                        onEdit={onEditStatement ? handleStartEdit : undefined}
                        isRejected={stmt.status === "rejected"}
                        onReject={
                          onRejectStatement
                            ? () => onRejectStatement(stmt.id)
                            : undefined
                        }
                        onRestore={
                          onAcceptStatement
                            ? () => onAcceptStatement(stmt.id)
                            : undefined
                        }
                        editLabel={copy.edit}
                        rejectLabel={copy.reject}
                        restoreLabel={copy.restore}
                      />
                    )}
                  </div>
                )}

                {stmt.explanation && (
                  <Trace>
                    <TraceLine className="text-xs">
                      <TraceIcon className="text-success">
                        <Icons.BadgeCheck />
                      </TraceIcon>
                      <TraceTitle className="overflow-visible whitespace-normal">
                        {stmt.explanation}
                      </TraceTitle>
                    </TraceLine>
                  </Trace>
                )}

                {!isReadOnly && !isEditing && showOriginalDiff && (
                  <StatementActions
                    className="justify-end"
                    onEdit={onEditStatement ? handleStartEdit : undefined}
                    isRejected={stmt.status === "rejected"}
                    onReject={
                      onRejectStatement
                        ? () => onRejectStatement(stmt.id)
                        : undefined
                    }
                    onRestore={
                      onAcceptStatement
                        ? () => onAcceptStatement(stmt.id)
                        : undefined
                    }
                    editLabel={copy.edit}
                    rejectLabel={copy.reject}
                    restoreLabel={copy.restore}
                  />
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
};

interface StatementEditorProps {
  readonly index: number;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onCancel: () => void;
  readonly onSave: () => void;
  readonly textareaClassName?: string;
  readonly ariaLabelPrefix: string;
  readonly cancelLabel: string;
  readonly saveLabel: string;
}

const StatementEditor = ({
  index,
  value,
  onChange,
  onCancel,
  onSave,
  textareaClassName,
  ariaLabelPrefix,
  cancelLabel,
  saveLabel,
}: StatementEditorProps) => (
  <div className="flex w-full flex-col gap-2">
    <Textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={3}
      className={textareaClassName}
      aria-label={`${ariaLabelPrefix} ${index + 1}`}
    />
    <div className="flex justify-end gap-1.5">
      <Button type="button" size="xs" variant="outline" onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button type="button" size="xs" disabled={!value.trim()} onClick={onSave}>
        {saveLabel}
      </Button>
    </div>
  </div>
);

interface StatementActionsProps {
  readonly className?: string;
  readonly isRejected?: boolean;
  readonly onEdit?: () => void;
  readonly onReject?: () => void;
  readonly onRestore?: () => void;
  readonly editLabel: string;
  readonly rejectLabel: string;
  readonly restoreLabel: string;
}

const StatementActions = ({
  className,
  isRejected = false,
  onEdit,
  onReject,
  onRestore,
  editLabel,
  rejectLabel,
  restoreLabel,
}: StatementActionsProps) => (
  <div className={`flex shrink-0 items-center gap-1 ${className ?? ""}`}>
    {onEdit && (
      <Button type="button" size="xs" variant="ghost" onClick={onEdit}>
        <Icons.Edit data-icon="inline-start" />
        {editLabel}
      </Button>
    )}
    {isRejected
      ? onRestore && (
          <Button type="button" size="xs" variant="ghost" onClick={onRestore}>
            <Icons.Undo2 data-icon="inline-start" />
            {restoreLabel}
          </Button>
        )
      : onReject && (
          <Button type="button" size="xs" variant="ghost" onClick={onReject}>
            <Icons.X data-icon="inline-start" />
            {rejectLabel}
          </Button>
        )}
  </div>
);
