"use client";

import { useEffect, useState } from "react";

import { useTranslation } from "@workspace/i18n";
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
import { Separator } from "@workspace/ui-web/separator";
import { Textarea } from "@workspace/ui-web/textarea";
import { Toggle } from "@workspace/ui-web/toggle";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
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
  /** While a statement mutation is in flight; disables actions instead of silently dropping them. */
  readonly isSavingStatement?: boolean;
  readonly isReadOnly?: boolean;
  readonly documentId?: string;
  readonly documentType?: "resume" | "cover_letter";
  readonly targetRole?: string;
  readonly targetCompany?: string;
  readonly coverLetter?: string | null;
  readonly verifiedClaimCount?: number;
}

interface DocumentScores {
  readonly documentId: string;
  readonly jdMatchPct: number;
  readonly bestPracticesScore: number;
  readonly parseSafe: boolean;
  readonly parseIssues: string[];
  readonly keywordGap: { matched: string[]; missing: string[] };
}

const DIFF_PREFIX = "nextjob.diff.viewer";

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
  isSavingStatement = false,
  isReadOnly = false,
  documentId,
  documentType = "resume",
  targetRole,
  targetCompany,
  coverLetter,
  verifiedClaimCount,
}: VisualDiffViewerProps) => {
  const { t } = useTranslation("dashboard");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [showOriginalDiff, setShowOriginalDiff] = useState(false);
  const [viewMode, setViewMode] = useState<"diff" | "preview">("diff");
  const [scoresRecord, setScoresRecord] = useState<
    Record<string, DocumentScores>
  >({});

  const activeScores = documentId ? (scoresRecord[documentId] ?? null) : null;

  useEffect(() => {
    if (!documentId) return;
    if (scoresRecord[documentId]) return;
    const controller = new AbortController();
    const loadScores = async () => {
      try {
        const res = await fetch(
          `/api/nextjob/tailoring/scores?documentId=${encodeURIComponent(documentId)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (controller.signal.aborted || !res.ok) return;
        const data = (await res.json()) as DocumentScores;
        if (controller.signal.aborted || data.documentId !== documentId) {
          return;
        }
        setScoresRecord((prev) => ({ ...prev, [documentId]: data }));
      } catch {
        // Graceful failure: scores card is simply hidden.
      }
    };
    void loadScores();
    return () => {
      controller.abort();
    };
  }, [documentId, scoresRecord]);

  const activeStatements = statements.filter(
    (stmt) => stmt.status !== "rejected",
  );
  const totalClaimsUsed =
    verifiedClaimCount ??
    new Set(statements.flatMap((stmt) => stmt.sourceClaimIds)).size;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {documentType === "cover_letter"
            ? t(`${DIFF_PREFIX}.coverLetterHeading`)
            : t(`${DIFF_PREFIX}.heading`)}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            variant="outline"
            size="sm"
            multiple={false}
            value={[viewMode]}
            onValueChange={(values) => {
              const next = values[0];
              if (next === "diff" || next === "preview") {
                setViewMode(next);
              }
            }}
          >
            <ToggleGroupItem value="diff" className="text-xs">
              <Icons.Code data-icon="inline-start" />
              <span>{t(`${DIFF_PREFIX}.diffViewMode`)}</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="preview" className="text-xs">
              <Icons.FileText data-icon="inline-start" />
              <span>{t(`${DIFF_PREFIX}.previewMode`)}</span>
            </ToggleGroupItem>
          </ToggleGroup>

          {viewMode === "diff" && (
            <Toggle
              size="sm"
              variant="outline"
              pressed={showOriginalDiff}
              onPressedChange={setShowOriginalDiff}
            >
              {showOriginalDiff
                ? t(`${DIFF_PREFIX}.hideOriginal`)
                : t(`${DIFF_PREFIX}.compareOriginal`)}
            </Toggle>
          )}
        </div>
      </div>

      {activeScores && (
        <Card className="bg-muted/25">
          <CardContent className="flex flex-col gap-2 p-4">
            <span className="text-xs font-medium">
              {t(`${DIFF_PREFIX}.scoresHeading`)}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <span className="text-muted-foreground">
                {t(`${DIFF_PREFIX}.keywordMatchLabel`)}{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {activeScores.jdMatchPct}%
                </span>
              </span>
              <span className="text-muted-foreground">
                {t(`${DIFF_PREFIX}.bestPracticesLabel`)}{" "}
                <span className="text-foreground font-medium tabular-nums">
                  {activeScores.bestPracticesScore}/100
                </span>
              </span>
              <span className="text-muted-foreground flex items-center gap-1.5">
                {t(`${DIFF_PREFIX}.parseCheckLabel`)}
                {activeScores.parseSafe ? (
                  <Badge variant="success" className="text-[11px]">
                    {t(`${DIFF_PREFIX}.parsePass`)}
                  </Badge>
                ) : (
                  <Badge variant="destructive" className="text-[11px]">
                    {t(`${DIFF_PREFIX}.parseFail`)}
                  </Badge>
                )}
              </span>
            </div>

            {!activeScores.parseSafe && activeScores.parseIssues.length > 0 && (
              <div className="flex flex-col gap-1">
                <span className="text-muted-foreground text-[11px]">
                  {t(`${DIFF_PREFIX}.parseIssuesLabel`)}:
                </span>
                <ul className="text-muted-foreground list-disc space-y-0.5 ps-4 text-[11px]">
                  {activeScores.parseIssues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            {(activeScores.keywordGap.matched.length > 0 ||
              activeScores.keywordGap.missing.length > 0) && (
              <div className="flex flex-col gap-1.5">
                {activeScores.keywordGap.matched.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground text-[11px]">
                      {t(`${DIFF_PREFIX}.matchedSkillsLabel`)}:
                    </span>
                    {activeScores.keywordGap.matched.map((skill, sIdx) => (
                      <Badge
                        key={`${skill}-${sIdx}`}
                        variant="success"
                        className="text-[11px]"
                      >
                        {skill}
                      </Badge>
                    ))}
                  </div>
                )}
                {activeScores.keywordGap.missing.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-muted-foreground text-[11px]">
                      {t(`${DIFF_PREFIX}.missingSkillsLabel`)}:
                    </span>
                    {activeScores.keywordGap.missing.map((skill, sIdx) => (
                      <Badge
                        key={`${skill}-${sIdx}`}
                        variant="destructive"
                        className="text-[11px]"
                      >
                        {skill}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {viewMode === "preview" ? (
        <Card>
          <CardContent className="flex flex-col gap-4 p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                {targetRole && (
                  <h3 className="font-serif text-lg font-semibold">
                    {targetRole}
                  </h3>
                )}
                {targetCompany && (
                  <p className="text-muted-foreground text-xs">
                    {targetCompany}
                  </p>
                )}
              </div>
              <Badge variant="success" className="tabular-nums">
                <Icons.BadgeCheck data-icon="inline-start" />
                <span>
                  {t(`${DIFF_PREFIX}.verifiedClaimsLabel`, {
                    count: totalClaimsUsed,
                  })}
                </span>
              </Badge>
            </div>

            <Separator />

            {activeStatements.length === 0 ? (
              coverLetter && documentType === "cover_letter" ? (
                <p
                  dir="auto"
                  className="text-foreground text-sm leading-relaxed whitespace-pre-line"
                >
                  {coverLetter}
                </p>
              ) : (
                <p className="text-muted-foreground text-xs">
                  {t(`${DIFF_PREFIX}.noActiveStatements`)}
                </p>
              )
            ) : (
              <div className="flex flex-col gap-3">
                {activeStatements.map((stmt) => (
                  <p
                    key={stmt.id}
                    dir="auto"
                    className="text-foreground text-sm leading-relaxed"
                  >
                    {stmt.proposedText}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="divide-y p-0">
            {statements.map((stmt, idx) => {
              const added = showOriginalDiff
                ? stmt.keywordsAdded && stmt.keywordsAdded.length > 0
                  ? stmt.keywordsAdded
                  : computeAddedWords(stmt.originalText, stmt.proposedText)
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
                          stmt.status === "rejected"
                            ? "destructive"
                            : "secondary"
                        }
                        className="text-xs"
                      >
                        {stmt.status === "rejected"
                          ? t(`${DIFF_PREFIX}.statusRejected`)
                          : t(`${DIFF_PREFIX}.statusEdited`)}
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
                            isSaving={isSavingStatement}
                            textareaClassName="bg-background text-xs leading-relaxed"
                            ariaLabelPrefix={t(
                              `${DIFF_PREFIX}.editBulletPrefix`,
                            )}
                            cancelLabel={t(`${DIFF_PREFIX}.cancel`)}
                            saveLabel={t(`${DIFF_PREFIX}.save`)}
                          />
                        </div>
                      ) : (
                        <CodeBlock size="sm" className="bg-muted/25">
                          <CodeBlockHeader className="border-b pb-2">
                            <CodeBlockTitle className="text-xs">
                              {stmt.status === "edited"
                                ? t(`${DIFF_PREFIX}.customDiff`)
                                : t(`${DIFF_PREFIX}.originalToTailored`)}
                            </CodeBlockTitle>
                            <CodeBlockActions>
                              <CodeBlockCopyButton
                                value={stmt.proposedText}
                                copyLabel={t(`${DIFF_PREFIX}.copy`)}
                                copiedLabel={t(`${DIFF_PREFIX}.copied`)}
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
                      isSaving={isSavingStatement}
                      textareaClassName="text-sm leading-relaxed"
                      ariaLabelPrefix={t(`${DIFF_PREFIX}.editBulletPrefix`)}
                      cancelLabel={t(`${DIFF_PREFIX}.cancel`)}
                      saveLabel={t(`${DIFF_PREFIX}.save`)}
                    />
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <p
                        dir="auto"
                        className="text-foreground text-sm leading-relaxed"
                      >
                        {stmt.proposedText}
                      </p>
                      {!isReadOnly && (
                        <StatementActions
                          onEdit={onEditStatement ? handleStartEdit : undefined}
                          isRejected={stmt.status === "rejected"}
                          isSaving={isSavingStatement}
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
                          editLabel={t(`${DIFF_PREFIX}.edit`)}
                          rejectLabel={t(`${DIFF_PREFIX}.reject`)}
                          restoreLabel={t(`${DIFF_PREFIX}.restore`)}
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
                      isSaving={isSavingStatement}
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
                      editLabel={t(`${DIFF_PREFIX}.edit`)}
                      rejectLabel={t(`${DIFF_PREFIX}.reject`)}
                      restoreLabel={t(`${DIFF_PREFIX}.restore`)}
                    />
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

interface StatementEditorProps {
  readonly index: number;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onCancel: () => void;
  readonly onSave: () => void;
  readonly isSaving?: boolean;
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
  isSaving = false,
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
      <Button
        type="button"
        size="xs"
        disabled={isSaving || !value.trim()}
        onClick={onSave}
      >
        {saveLabel}
      </Button>
    </div>
  </div>
);

interface StatementActionsProps {
  readonly className?: string;
  readonly isRejected?: boolean;
  readonly isSaving?: boolean;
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
  isSaving = false,
  onEdit,
  onReject,
  onRestore,
  editLabel,
  rejectLabel,
  restoreLabel,
}: StatementActionsProps) => (
  <div className={`flex shrink-0 items-center gap-1 ${className ?? ""}`}>
    {onEdit && (
      <Button
        type="button"
        size="xs"
        variant="ghost"
        disabled={isSaving}
        onClick={onEdit}
      >
        <Icons.Edit data-icon="inline-start" />
        {editLabel}
      </Button>
    )}
    {isRejected
      ? onRestore && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={isSaving}
            onClick={onRestore}
          >
            <Icons.Undo2 data-icon="inline-start" />
            {restoreLabel}
          </Button>
        )
      : onReject && (
          <Button
            type="button"
            size="xs"
            variant="ghost"
            disabled={isSaving}
            onClick={onReject}
          >
            <Icons.X data-icon="inline-start" />
            {rejectLabel}
          </Button>
        )}
  </div>
);
