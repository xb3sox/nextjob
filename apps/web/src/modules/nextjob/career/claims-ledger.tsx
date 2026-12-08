"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useEffect, useMemo, useState } from "react";

import { useTranslation } from "@workspace/i18n";
import { Alert, AlertDescription, AlertTitle } from "@workspace/ui-web/alert";
import { Badge } from "@workspace/ui-web/badge";
import { Button } from "@workspace/ui-web/button";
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
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Field, FieldGroup, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import { Spinner } from "@workspace/ui-web/spinner";
import { Textarea } from "@workspace/ui-web/textarea";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";
import {
  Trace,
  TraceDescription,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@workspace/ui-web/trace";

import { InlineNotice } from "../inline-notice";
import { ReceiptEmpty } from "../receipt-empty";
import { DEEP_LINK_PARAM } from "../today-links";

import type { CareerClaimItem, ClaimActionPayload } from "./types";

interface ClaimsLedgerProps {
  readonly claims: CareerClaimItem[];
  /** The claims are being refetched; a linked claim may still arrive. */
  readonly isRefreshing?: boolean;
  readonly isAddClaimOpen: boolean;
  readonly onAddClaimOpenChange: (open: boolean) => void;
  readonly onVerifyAction: (payload: ClaimActionPayload) => Promise<boolean>;
  readonly onCreateManualClaim: (payload: {
    category: CareerClaimItem["category"];
    title: string;
    organization?: string;
    location?: string;
    startDate?: string;
    endDate?: string;
    description: string;
    skills: string[];
  }) => Promise<boolean>;
}

const SELECTABLE_CATEGORIES: readonly CareerClaimItem["category"][] = [
  "experience",
  "skill",
  "achievement",
  "project",
  "education",
  "certification",
  "language",
  "portfolio",
  "recommendation",
  "summary",
];

const CLAIMS_PREFIX = "nextjob.career.claims";

/** The DOM id of a claim's title, the target of a deep link. */
const claimTitleId = (claimId: string): string => `claim-${claimId}`;

function getStatusBadgeVariant(status: CareerClaimItem["verificationStatus"]) {
  switch (status) {
    case "verified":
      return "success";
    case "disputed":
      return "destructive";
    case "pending_review":
    case "unverified":
      // Waiting on the candidate to check it.
      return "warning";
    default:
      return "outline";
  }
}

const formatYearMonth = (value: string, locale: string): string => {
  const [year, month] = value.split("-");
  const monthNumber = Number(month);
  if (
    !year ||
    !month ||
    !/^\d{4}$/.test(year) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    return value;
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(Number(year), monthNumber - 1, 1)));
  } catch {
    return value;
  }
};

export function ClaimsLedger({
  claims,
  isRefreshing = false,
  isAddClaimOpen,
  onAddClaimOpenChange,
  onVerifyAction,
  onCreateManualClaim,
}: ClaimsLedgerProps) {
  const { t, i18n } = useTranslation("dashboard");
  const categoryOptions = useMemo(
    () =>
      SELECTABLE_CATEGORIES.map((value) => ({
        value,
        label: t(`${CLAIMS_PREFIX}.categories.${value}`),
      })),
    [t],
  );
  const conflictFieldLabels: Record<string, string> = {
    title: t(`${CLAIMS_PREFIX}.conflictFieldLabels.title`),
    organization: t(`${CLAIMS_PREFIX}.conflictFieldLabels.organization`),
    location: t(`${CLAIMS_PREFIX}.conflictFieldLabels.location`),
    startDate: t(`${CLAIMS_PREFIX}.conflictFieldLabels.startDate`),
    endDate: t(`${CLAIMS_PREFIX}.conflictFieldLabels.endDate`),
    description: t(`${CLAIMS_PREFIX}.conflictFieldLabels.description`),
    skills: t(`${CLAIMS_PREFIX}.conflictFieldLabels.skills`),
    metrics: t(`${CLAIMS_PREFIX}.conflictFieldLabels.metrics`),
  };

  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    claimId: string;
    action: "reject" | "archive";
  } | null>(null);

  const [editingClaim, setEditingClaim] = useState<CareerClaimItem | null>(
    null,
  );
  const [editTitle, setEditTitle] = useState("");
  const [editOrg, setEditOrg] = useState("");
  const [editStartDate, setEditStartDate] = useState("");
  const [editEndDate, setEditEndDate] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  const [newCategory, setNewCategory] =
    useState<CareerClaimItem["category"]>("experience");
  const [newTitle, setNewTitle] = useState("");
  const [newOrg, setNewOrg] = useState("");
  const [newLocation, setNewLocation] = useState("");
  const [newStartDate, setNewStartDate] = useState("");
  const [newEndDate, setNewEndDate] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newSkills, setNewSkills] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const pendingClaims = useMemo(
    () =>
      claims.filter(
        (claim) =>
          claim.verificationStatus === "pending_review" ||
          claim.verificationStatus === "unverified" ||
          claim.verificationStatus === "disputed",
      ),
    [claims],
  );

  const activeLedgerClaims = useMemo(
    () =>
      claims.filter(
        (claim) =>
          claim.verificationStatus === "verified" ||
          claim.verificationStatus === "archived",
      ),
    [claims],
  );

  const ledgerClaims = useMemo(() => {
    if (selectedCategory === "all") return activeLedgerClaims;
    return activeLedgerClaims.filter(
      (claim) => claim.category === selectedCategory,
    );
  }, [activeLedgerClaims, selectedCategory]);

  // ?id names one claim (a Today link or a direct link): scroll to it and
  // move focus to its title so keyboard and screen reader users land there.
  const [linkedClaimId, setLinkedClaimId] = useQueryState(
    DEEP_LINK_PARAM,
    parseAsString,
  );
  // Only claims shown on the page count: a rejected one has no row to open.
  const hasLinkedClaim =
    linkedClaimId !== null &&
    [...pendingClaims, ...ledgerClaims].some(
      (claim) => claim.id === linkedClaimId,
    );
  const isLinkedClaimMissing =
    linkedClaimId !== null && !hasLinkedClaim && !isRefreshing;
  useEffect(() => {
    if (!linkedClaimId || !hasLinkedClaim) return;
    const title = document.getElementById(claimTitleId(linkedClaimId));
    if (!title) return;
    title.scrollIntoView({ block: "center" });
    title.focus({ preventScroll: true });
  }, [linkedClaimId, hasLinkedClaim]);

  async function runAction(payload: ClaimActionPayload): Promise<boolean> {
    setBusyClaimId(payload.claimId);
    try {
      return await onVerifyAction(payload);
    } finally {
      setBusyClaimId(null);
    }
  }

  function handleConfirmDialogOpenChange(open: boolean) {
    if (!open) {
      setConfirmAction(null);
    }
  }

  async function handleConfirmAction() {
    if (!confirmAction) return;
    const ok = await runAction({
      claimId: confirmAction.claimId,
      action: confirmAction.action,
    });
    if (ok) {
      setConfirmAction(null);
    }
  }

  function handleEditDialogOpenChange(open: boolean) {
    if (!open) {
      setEditingClaim(null);
      setEditError(null);
    }
  }

  function handleAddDialogOpenChange(open: boolean) {
    setCreateError(null);
    onAddClaimOpenChange(open);
  }

  function openEditDialog(claim: CareerClaimItem) {
    setEditingClaim(claim);
    setEditTitle(claim.title);
    setEditOrg(claim.organization ?? "");
    setEditStartDate(claim.startDate ?? "");
    setEditEndDate(claim.endDate ?? "");
    setEditDescription(claim.description);
    setEditSkills(claim.skills.join(", "));
    setEditError(null);
  }

  async function handleSaveEdit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingClaim) return;
    setEditError(null);
    const trimmedTitle = editTitle.trim();
    const trimmedDescription = editDescription.trim();
    if (!trimmedTitle || !trimmedDescription) {
      setEditError(t(`${CLAIMS_PREFIX}.missingFieldsError`));
      return;
    }

    try {
      const ok = await runAction({
        claimId: editingClaim.id,
        action: "edit",
        updates: {
          title: trimmedTitle,
          organization: editOrg.trim() ? editOrg.trim() : null,
          startDate: editStartDate.trim() ? editStartDate.trim() : null,
          endDate: editEndDate.trim() ? editEndDate.trim() : null,
          description: trimmedDescription,
          skills: editSkills
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean),
        },
      });
      if (ok) {
        setEditingClaim(null);
        setEditError(null);
      } else {
        setEditError(t(`${CLAIMS_PREFIX}.editFailedError`));
      }
    } catch {
      setEditError(t(`${CLAIMS_PREFIX}.editFailedError`));
    }
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    if (!newTitle.trim() || !newDescription.trim()) {
      setCreateError(t(`${CLAIMS_PREFIX}.missingFieldsError`));
      return;
    }
    setIsCreating(true);
    try {
      const ok = await onCreateManualClaim({
        category: newCategory,
        title: newTitle.trim(),
        organization: newOrg.trim() || undefined,
        location: newLocation.trim() || undefined,
        startDate: newStartDate.trim() || undefined,
        endDate: newEndDate.trim() || undefined,
        description: newDescription.trim(),
        skills: newSkills
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
      });
      if (ok) {
        setNewTitle("");
        setNewOrg("");
        setNewLocation("");
        setNewStartDate("");
        setNewEndDate("");
        setNewDescription("");
        setNewSkills("");
        setCreateError(null);
        onAddClaimOpenChange(false);
      } else {
        setCreateError(t(`${CLAIMS_PREFIX}.createFailedError`));
      }
    } catch {
      setCreateError(t(`${CLAIMS_PREFIX}.createFailedError`));
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {isLinkedClaimMissing ? (
        <InlineNotice
          tone="info"
          message={t(`${CLAIMS_PREFIX}.linkedClaimMissing`)}
          onDismiss={() => void setLinkedClaimId(null)}
          dismissLabel={t("nextjob.career.workspace.dismissNotice")}
        />
      ) : null}
      {pendingClaims.length > 0 ? (
        <section
          aria-label={t(`${CLAIMS_PREFIX}.needsReviewAria`)}
          className="border-warning/40 flex flex-col rounded-xl border"
        >
          <header className="border-warning/30 bg-warning/5 flex flex-col gap-1 rounded-t-xl border-b px-4 py-3 sm:px-5">
            <div className="flex flex-wrap items-center gap-2">
              <Icons.AlertCircle className="text-warning size-4" aria-hidden />
              <h2 className="text-base font-semibold">
                {t(`${CLAIMS_PREFIX}.needsReviewTitle`)}
              </h2>
              <Badge variant="warning" className="tabular-nums">
                {pendingClaims.length}
              </Badge>
            </div>
            <p className="text-muted-foreground text-sm">
              {t(`${CLAIMS_PREFIX}.needsReviewDesc`)}
            </p>
          </header>

          <ul
            // Safari drops list semantics once Preflight removes the markers.
            // oxlint-disable-next-line jsx-a11y/no-redundant-roles
            role="list"
            className="divide-y"
          >
            {pendingClaims.map((claim) => (
              <li
                key={claim.id}
                className="flex flex-col gap-3 px-4 py-4 sm:px-5"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {t(`${CLAIMS_PREFIX}.categories.${claim.category}`)}
                    </Badge>
                    <Badge
                      variant={getStatusBadgeVariant(claim.verificationStatus)}
                    >
                      {t(
                        `${CLAIMS_PREFIX}.statuses.${claim.verificationStatus}`,
                      )}
                    </Badge>
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h3
                      id={claimTitleId(claim.id)}
                      tabIndex={-1}
                      // Focused only by a deep link; the ring shows where.
                      className="focus:ring-ring rounded-sm text-base font-medium outline-none focus:ring-2"
                    >
                      {claim.title}
                    </h3>
                    {claim.organization ? (
                      <p className="text-muted-foreground text-sm">
                        {claim.organization}
                        {claim.location ? ` · ${claim.location}` : ""}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed">{claim.description}</p>

                  {claim.conflictDetails ? (
                    <Alert variant="destructive">
                      <Icons.AlertCircle />
                      <AlertTitle>
                        {t(`${CLAIMS_PREFIX}.conflictingDetails`)}
                      </AlertTitle>
                      <AlertDescription className="flex w-full flex-col gap-2 text-xs">
                        <p>{claim.conflictDetails.reason}</p>
                        <Trace>
                          {claim.conflictDetails.differences.map((diff) => (
                            <TraceLine
                              key={diff.field}
                              status="error"
                              className="text-xs"
                            >
                              <TraceIcon>
                                <Icons.AlertCircle />
                              </TraceIcon>
                              <TraceTitle className="overflow-visible font-medium whitespace-normal capitalize">
                                {conflictFieldLabels[diff.field] ?? diff.field}:
                              </TraceTitle>
                              <TraceDescription className="whitespace-normal">
                                {diff.existingValue} → {diff.proposedValue}
                              </TraceDescription>
                            </TraceLine>
                          ))}
                        </Trace>
                      </AlertDescription>
                    </Alert>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  {claim.conflictDetails ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyClaimId === claim.id}
                        onClick={() =>
                          runAction({
                            claimId: claim.id,
                            action: "resolve_conflict_keep_existing",
                          })
                        }
                      >
                        {t(`${CLAIMS_PREFIX}.keepExisting`)}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyClaimId === claim.id}
                        onClick={() =>
                          runAction({
                            claimId: claim.id,
                            action: "resolve_conflict_accept_proposed",
                          })
                        }
                      >
                        {t(`${CLAIMS_PREFIX}.acceptUpdate`)}
                      </Button>
                    </>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        runAction({ claimId: claim.id, action: "confirm" })
                      }
                    >
                      <Icons.Check data-icon="inline-start" />
                      {t(`${CLAIMS_PREFIX}.approve`)}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyClaimId === claim.id}
                    onClick={() => openEditDialog(claim)}
                  >
                    {t(`${CLAIMS_PREFIX}.edit`)}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busyClaimId === claim.id}
                    onClick={() =>
                      setConfirmAction({ claimId: claim.id, action: "reject" })
                    }
                  >
                    {t(`${CLAIMS_PREFIX}.dismiss`)}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section
        aria-label={t(`${CLAIMS_PREFIX}.sectionAria`)}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {t(`${CLAIMS_PREFIX}.sectionTitle`)}
            </h2>
            <p className="text-muted-foreground text-xs">
              {t(`${CLAIMS_PREFIX}.sectionDesc`)}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => handleAddDialogOpenChange(true)}
          >
            <Icons.Plus data-icon="inline-start" />
            {t(`${CLAIMS_PREFIX}.addExperience`)}
          </Button>
        </div>

        <ToggleGroup
          aria-label={t(`${CLAIMS_PREFIX}.categoryFilterAria`)}
          variant="outline"
          size="sm"
          multiple={false}
          value={[selectedCategory]}
          onValueChange={(values) => {
            const next = values[0];
            setSelectedCategory(next ?? "all");
          }}
        >
          <ToggleGroupItem value="all">
            {t(`${CLAIMS_PREFIX}.filterAll`)} ({activeLedgerClaims.length})
          </ToggleGroupItem>
          {categoryOptions.map((category) => {
            const count = activeLedgerClaims.filter(
              (c) => c.category === category.value,
            ).length;
            if (count === 0) return null;
            return (
              <ToggleGroupItem key={category.value} value={category.value}>
                {category.label} ({count})
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>

        {ledgerClaims.length === 0 ? (
          <Empty className="border py-12">
            <EmptyHeader>
              <EmptyMedia>
                <ReceiptEmpty size={96} />
              </EmptyMedia>
              <EmptyTitle>{t(`${CLAIMS_PREFIX}.emptyTitle`)}</EmptyTitle>
              <EmptyDescription>
                {t(`${CLAIMS_PREFIX}.emptyDesc`)}
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => handleAddDialogOpenChange(true)}
              >
                {t(`${CLAIMS_PREFIX}.addExperience`)}
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul
            // Safari drops list semantics once Preflight removes the markers.
            // oxlint-disable-next-line jsx-a11y/no-redundant-roles
            role="list"
            className="divide-y rounded-xl border"
          >
            {ledgerClaims.map((claim) => (
              <li
                key={claim.id}
                className="flex flex-col gap-3 px-4 py-4 sm:px-5"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">
                      {t(`${CLAIMS_PREFIX}.categories.${claim.category}`)}
                    </Badge>
                    <Badge
                      variant={getStatusBadgeVariant(claim.verificationStatus)}
                    >
                      {t(
                        `${CLAIMS_PREFIX}.statuses.${claim.verificationStatus}`,
                      )}
                    </Badge>
                    {claim.startDate ? (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {formatYearMonth(claim.startDate, i18n.language)} –{" "}
                        {claim.isCurrent
                          ? t(`${CLAIMS_PREFIX}.present`)
                          : claim.endDate
                            ? formatYearMonth(claim.endDate, i18n.language)
                            : t(`${CLAIMS_PREFIX}.present`)}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <h3
                      id={claimTitleId(claim.id)}
                      tabIndex={-1}
                      // Focused only by a deep link; the ring shows where.
                      className="focus:ring-ring rounded-sm text-base font-medium outline-none focus:ring-2"
                    >
                      {claim.title}
                    </h3>
                    {claim.organization ? (
                      <p className="text-muted-foreground text-sm">
                        {claim.organization}
                        {claim.location ? ` · ${claim.location}` : ""}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  <p className="text-sm leading-relaxed">{claim.description}</p>
                  {claim.metrics.length > 0 || claim.skills.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {claim.metrics.map((metric, mIdx) => (
                        <Badge
                          key={`${claim.id}-metric-${metric}-${mIdx}`}
                          variant="success"
                        >
                          {metric}
                        </Badge>
                      ))}
                      {claim.skills.map((skill, sIdx) => (
                        <Badge
                          key={`${claim.id}-skill-${skill}-${sIdx}`}
                          variant="secondary"
                        >
                          {skill}
                        </Badge>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyClaimId === claim.id}
                    onClick={() => openEditDialog(claim)}
                  >
                    {t(`${CLAIMS_PREFIX}.edit`)}
                  </Button>
                  {claim.verificationStatus === "verified" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        setConfirmAction({
                          claimId: claim.id,
                          action: "archive",
                        })
                      }
                    >
                      {t(`${CLAIMS_PREFIX}.archive`)}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyClaimId === claim.id}
                      onClick={() =>
                        runAction({ claimId: claim.id, action: "confirm" })
                      }
                    >
                      {t(`${CLAIMS_PREFIX}.restore`)}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={Boolean(editingClaim)}
        onOpenChange={handleEditDialogOpenChange}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t(`${CLAIMS_PREFIX}.editDialogTitle`)}</DialogTitle>
            <DialogDescription>
              {t(`${CLAIMS_PREFIX}.editDialogDesc`)}
            </DialogDescription>
          </DialogHeader>

          {editError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{editError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleSaveEdit} className="flex flex-col gap-4">
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="edit-claim-title">
                  {t(`${CLAIMS_PREFIX}.titleLabel`)}
                </FieldLabel>
                <Input
                  id="edit-claim-title"
                  value={editTitle}
                  onChange={(event) => setEditTitle(event.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-claim-org">
                  {t(`${CLAIMS_PREFIX}.orgLabel`)}
                </FieldLabel>
                <Input
                  id="edit-claim-org"
                  value={editOrg}
                  onChange={(event) => setEditOrg(event.target.value)}
                />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="edit-claim-start-date">
                    {t(`${CLAIMS_PREFIX}.startDateLabel`)}
                  </FieldLabel>
                  <Input
                    id="edit-claim-start-date"
                    value={editStartDate}
                    onChange={(event) => setEditStartDate(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.startDatePlaceholder`)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="edit-claim-end-date">
                    {t(`${CLAIMS_PREFIX}.endDateLabel`)}
                  </FieldLabel>
                  <Input
                    id="edit-claim-end-date"
                    value={editEndDate}
                    onChange={(event) => setEditEndDate(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.endDatePlaceholder`)}
                  />
                </Field>
              </div>
              <Field>
                <FieldLabel htmlFor="edit-claim-desc">
                  {t(`${CLAIMS_PREFIX}.descLabel`)}
                </FieldLabel>
                <Textarea
                  id="edit-claim-desc"
                  rows={4}
                  value={editDescription}
                  onChange={(event) => setEditDescription(event.target.value)}
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="edit-claim-skills">
                  {t(`${CLAIMS_PREFIX}.skillsLabel`)}
                </FieldLabel>
                <Input
                  id="edit-claim-skills"
                  value={editSkills}
                  onChange={(event) => setEditSkills(event.target.value)}
                />
              </Field>
            </FieldGroup>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleEditDialogOpenChange(false)}
              >
                {t(`${CLAIMS_PREFIX}.cancel`)}
              </Button>
              <Button
                type="submit"
                disabled={
                  !editTitle.trim() ||
                  !editDescription.trim() ||
                  busyClaimId === editingClaim?.id
                }
              >
                {t(`${CLAIMS_PREFIX}.saveChanges`)}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={isAddClaimOpen} onOpenChange={handleAddDialogOpenChange}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t(`${CLAIMS_PREFIX}.addDialogTitle`)}</DialogTitle>
            <DialogDescription>
              {t(`${CLAIMS_PREFIX}.addDialogDesc`)}
            </DialogDescription>
          </DialogHeader>

          {createError ? (
            <Alert variant="destructive" role="alert">
              <Icons.AlertCircle />
              <AlertDescription>{createError}</AlertDescription>
            </Alert>
          ) : null}

          <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
            <FieldGroup>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="claim-category-select">
                    {t(`${CLAIMS_PREFIX}.categoryLabel`)}
                  </FieldLabel>
                  <Select
                    items={categoryOptions}
                    value={newCategory}
                    onValueChange={(value) => {
                      const matched = categoryOptions.find(
                        (item) => item.value === value,
                      );
                      if (matched) {
                        setNewCategory(matched.value);
                      }
                    }}
                  >
                    <SelectTrigger
                      id="claim-category-select"
                      className="w-full"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {categoryOptions.map((category) => (
                          <SelectItem
                            key={category.value}
                            value={category.value}
                          >
                            {category.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-org">
                    {t(`${CLAIMS_PREFIX}.orgLabel`)}
                  </FieldLabel>
                  <Input
                    id="new-claim-org"
                    value={newOrg}
                    onChange={(event) => setNewOrg(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.orgPlaceholder`)}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="new-claim-title">
                    {t(`${CLAIMS_PREFIX}.titleLabel`)}
                  </FieldLabel>
                  <Input
                    id="new-claim-title"
                    value={newTitle}
                    onChange={(event) => setNewTitle(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.titlePlaceholder`)}
                    required
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-location">
                    {t(`${CLAIMS_PREFIX}.locationLabel`)}
                  </FieldLabel>
                  <Input
                    id="new-claim-location"
                    value={newLocation}
                    onChange={(event) => setNewLocation(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.locationPlaceholder`)}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="new-claim-start-date">
                    {t(`${CLAIMS_PREFIX}.startDateLabel`)}
                  </FieldLabel>
                  <Input
                    id="new-claim-start-date"
                    value={newStartDate}
                    onChange={(event) => setNewStartDate(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.startDatePlaceholder`)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="new-claim-end-date">
                    {t(`${CLAIMS_PREFIX}.endDateLabel`)}
                  </FieldLabel>
                  <Input
                    id="new-claim-end-date"
                    value={newEndDate}
                    onChange={(event) => setNewEndDate(event.target.value)}
                    placeholder={t(`${CLAIMS_PREFIX}.endDatePlaceholder`)}
                  />
                </Field>
              </div>

              <Field>
                <FieldLabel htmlFor="new-claim-desc">
                  {t(`${CLAIMS_PREFIX}.detailsImpactLabel`)}
                </FieldLabel>
                <Textarea
                  id="new-claim-desc"
                  rows={4}
                  value={newDescription}
                  onChange={(event) => setNewDescription(event.target.value)}
                  placeholder={t(`${CLAIMS_PREFIX}.detailsPlaceholder`)}
                  required
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="new-claim-skills">
                  {t(`${CLAIMS_PREFIX}.skillsLabel`)}
                </FieldLabel>
                <Input
                  id="new-claim-skills"
                  value={newSkills}
                  onChange={(event) => setNewSkills(event.target.value)}
                  placeholder={t(`${CLAIMS_PREFIX}.skillsPlaceholder`)}
                />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleAddDialogOpenChange(false)}
              >
                {t(`${CLAIMS_PREFIX}.cancel`)}
              </Button>
              <Button type="submit" disabled={isCreating}>
                {isCreating && <Spinner data-icon="inline-start" />}
                <span>
                  {isCreating
                    ? t(`${CLAIMS_PREFIX}.adding`)
                    : t(`${CLAIMS_PREFIX}.saveExperience`)}
                </span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={confirmAction !== null}
        onOpenChange={handleConfirmDialogOpenChange}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirmAction?.action === "archive"
                ? t(`${CLAIMS_PREFIX}.archiveConfirmTitle`)
                : t(`${CLAIMS_PREFIX}.dismissConfirmTitle`)}
            </DialogTitle>
            <DialogDescription>
              {confirmAction?.action === "archive"
                ? t(`${CLAIMS_PREFIX}.archiveConfirmDesc`)
                : t(`${CLAIMS_PREFIX}.dismissConfirmDesc`)}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmAction(null)}
            >
              {t(`${CLAIMS_PREFIX}.cancel`)}
            </Button>
            <Button
              type="button"
              disabled={busyClaimId === confirmAction?.claimId}
              onClick={() => void handleConfirmAction()}
            >
              {busyClaimId === confirmAction?.claimId && (
                <Spinner data-icon="inline-start" />
              )}
              <span>
                {confirmAction?.action === "archive"
                  ? t(`${CLAIMS_PREFIX}.archive`)
                  : t(`${CLAIMS_PREFIX}.dismiss`)}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
