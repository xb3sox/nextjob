"use client";

import { useEffect, useMemo, useRef, useState } from "react";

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
import { Avatar, AvatarFallback } from "@workspace/ui-web/avatar";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@workspace/ui-web/dropdown-menu";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@workspace/ui-web/empty";
import { Field, FieldGroup, FieldLabel } from "@workspace/ui-web/field";
import { Icons } from "@workspace/ui-web/icons";
import { Input } from "@workspace/ui-web/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@workspace/ui-web/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui-web/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@workspace/ui-web/sheet";
import {
  Stepper,
  StepperIndicator,
  StepperItem,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@workspace/ui-web/stepper";
import { Textarea } from "@workspace/ui-web/textarea";
import {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineDot,
  TimelineHeader,
  TimelineItem,
  TimelineTitle,
} from "@workspace/ui-web/timeline";
import { toast } from "@workspace/ui-web/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@workspace/ui-web/tooltip";

import {
  DashboardHeader,
  DashboardHeaderDescription,
  DashboardHeaderTitle,
} from "~/modules/common/layout/dashboard/header";

import type {
  networkContactItemSchema,
  referralRequestItemSchema,
} from "@workspace/api/schema";
import type * as z from "zod";

type Contact = z.infer<typeof networkContactItemSchema>;
type Referral = z.infer<typeof referralRequestItemSchema>;

const REFERRAL_STATUS_KEYS = {
  draft: "nextjob.network.referrals.statusDraft",
  sent: "nextjob.network.referrals.statusSent",
  replied: "nextjob.network.referrals.statusReplied",
  accepted: "nextjob.network.referrals.statusAccepted",
  declined: "nextjob.network.referrals.statusDeclined",
} as const;

const REFERRAL_STEP_KEYS = {
  draft: "nextjob.network.referrals.stepDraft",
  sent: "nextjob.network.referrals.stepSent",
  replied: "nextjob.network.referrals.stepReplied",
} as const;

interface ContactFormState {
  name: string;
  company: string;
  role: string;
  email: string;
  relationship: string;
  notes: string;
}

const EMPTY_CONTACT_FORM: ContactFormState = {
  name: "",
  company: "",
  role: "",
  email: "",
  relationship: "connection",
  notes: "",
};

const getContactInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((part) => part.charAt(0).toUpperCase()).join("");
};

const REFERRAL_STEP_ORDER: Referral["status"][] = ["draft", "sent", "replied"];

interface NetworkWorkspaceProps {
  readonly initialContacts: Contact[];
  readonly initialReferrals: Referral[];
  readonly locale: string;
}

export const NetworkWorkspace = ({
  initialContacts,
  initialReferrals,
  locale,
}: NetworkWorkspaceProps) => {
  const { t } = useTranslation("dashboard");
  const resolvedLocale = locale === "ar" || locale === "es" ? locale : "en";
  const isArabic = resolvedLocale === "ar";

  const [contacts, setContacts] = useState<Contact[]>(initialContacts);
  const [referrals, setReferrals] = useState<Referral[]>(initialReferrals);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // Add / edit dialog
  const [isContactDialogOpen, setIsContactDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [contactForm, setContactForm] =
    useState<ContactFormState>(EMPTY_CONTACT_FORM);
  const [isSavingContact, setIsSavingContact] = useState(false);

  // Delete confirm
  const [deletingContact, setDeletingContact] = useState<Contact | null>(null);
  const [isDeletingContact, setIsDeletingContact] = useState(false);

  // Contact detail sheet
  const [detailContact, setDetailContact] = useState<Contact | null>(null);
  const [vouchMatches, setVouchMatches] = useState<
    {
      claimId: string;
      claimTitle: string;
      organization: string | null;
      matchReason: string;
    }[]
  >([]);
  const [isLoadingVouch, setIsLoadingVouch] = useState(false);
  const [referralJobTitle, setReferralJobTitle] = useState("");
  const [referralCompany, setReferralCompany] = useState("");
  const [isCreatingReferral, setIsCreatingReferral] = useState(false);

  // Outreach composer
  const [activeReferralId, setActiveReferralId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [draftTone, setDraftTone] = useState<"warm" | "direct" | "formal">(
    "warm",
  );
  const [isDrafting, setIsDrafting] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    return () => {
      controller.abort();
      abortRef.current = null;
    };
  }, []);
  const requestSignal = () => abortRef.current?.signal ?? undefined;

  // Staleness guards: in-flight responses are only applied while their
  // contact/referral is still the active one (the shared unmount-only
  // signal cannot cancel per-open requests).
  const detailContactIdRef = useRef<string | null>(null);
  const draftReferralIdRef = useRef<string | null>(null);

  // Cold-start hydration: RSC props come from the in-memory store which may
  // be pre-hydration on a fresh server; refetch through the API once mounted.
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/nextjob/network/contacts", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as { contacts: Contact[] };
        if (!controller.signal.aborted) setContacts(payload.contacts);
        return null;
      })
      .catch(() => {
        // Keep RSC seed data on failure.
      });
    fetch("/api/nextjob/network/referrals", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const payload = (await res.json()) as { referrals: Referral[] };
        if (!controller.signal.aborted) setReferrals(payload.referrals);
        return null;
      })
      .catch(() => {
        // Keep RSC seed data on failure.
      });
    return () => {
      controller.abort();
    };
  }, []);

  const showBanner = (key: string) => {
    // Callers pass literal keys from this file; cast keeps i18n typing happy.
    setErrorBanner(t(key as "nextjob.network.workspace.networkError"));
  };

  const filteredContacts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return contacts;
    return contacts.filter(
      (contact) =>
        contact.name.toLowerCase().includes(query) ||
        (contact.company ?? "").toLowerCase().includes(query) ||
        (contact.role ?? "").toLowerCase().includes(query),
    );
  }, [contacts, search]);

  const contactById = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact])),
    [contacts],
  );

  const referralsByContact = useMemo(() => {
    const map = new Map<string, Referral[]>();
    for (const referral of referrals) {
      const list = map.get(referral.contactId) ?? [];
      list.push(referral);
      map.set(referral.contactId, list);
    }
    return map;
  }, [referrals]);

  const openAddDialog = () => {
    setEditingContact(null);
    setContactForm(EMPTY_CONTACT_FORM);
    setIsContactDialogOpen(true);
  };

  const openEditDialog = (contact: Contact) => {
    setEditingContact(contact);
    setContactForm({
      name: contact.name,
      company: contact.company ?? "",
      role: contact.role ?? "",
      email: contact.email ?? "",
      relationship: contact.relationship,
      notes: contact.notes ?? "",
    });
    setIsContactDialogOpen(true);
  };

  const saveContact = async () => {
    if (contactForm.name.trim().length === 0) return;
    setIsSavingContact(true);
    try {
      const res = await fetch("/api/nextjob/network/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingContact ? { id: editingContact.id } : {}),
          name: contactForm.name.trim(),
          company: contactForm.company.trim() || undefined,
          role: contactForm.role.trim() || undefined,
          email: contactForm.email.trim() || undefined,
          relationship: contactForm.relationship || "connection",
          notes: contactForm.notes.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("save failed");
      const saved = (await res.json()) as Contact;
      setContacts((previous) => {
        const without = previous.filter((item) => item.id !== saved.id);
        return [saved, ...without];
      });
      setIsContactDialogOpen(false);
    } catch {
      showBanner("nextjob.network.workspace.saveFailed");
    } finally {
      setIsSavingContact(false);
    }
  };

  const confirmDeleteContact = async () => {
    if (!deletingContact) return;
    setIsDeletingContact(true);
    try {
      const res = await fetch(
        `/api/nextjob/network/contacts/${encodeURIComponent(deletingContact.id)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("delete failed");
      setContacts((previous) =>
        previous.filter((item) => item.id !== deletingContact.id),
      );
      setReferrals((previous) =>
        previous.filter((item) => item.contactId !== deletingContact.id),
      );
      setDetailContact(null);
      detailContactIdRef.current = null;
      setDeletingContact(null);
    } catch {
      showBanner("nextjob.network.workspace.deleteFailed");
    } finally {
      setIsDeletingContact(false);
    }
  };

  const openDetail = (contact: Contact) => {
    detailContactIdRef.current = contact.id;
    setDetailContact(contact);
    setVouchMatches([]);
    setReferralJobTitle("");
    setReferralCompany(contact.company ?? "");
    setActiveReferralId(null);
    draftReferralIdRef.current = null;
    setDraftText("");
    setIsLoadingVouch(true);
    const contactId = contact.id;
    fetch(
      `/api/nextjob/network/contacts/${encodeURIComponent(contact.id)}/vouch`,
      { cache: "no-store", signal: requestSignal() },
    )
      .then(async (res) => {
        if (!res.ok) throw new Error("vouch failed");
        const payload = (await res.json()) as { matches: typeof vouchMatches };
        if (detailContactIdRef.current === contactId) {
          setVouchMatches(payload.matches);
        }
        return null;
      })
      .catch(() => {
        if (detailContactIdRef.current === contactId) {
          showBanner("nextjob.network.detail.loadVouchFailed");
        }
      })
      .finally(() => {
        if (detailContactIdRef.current === contactId) {
          setIsLoadingVouch(false);
        }
      });
  };

  const createReferral = async (contact: Contact) => {
    setIsCreatingReferral(true);
    try {
      const res = await fetch("/api/nextjob/network/referrals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: contact.id,
          jobTitle: referralJobTitle.trim() || undefined,
          company: referralCompany.trim() || undefined,
        }),
      });
      if (!res.ok) throw new Error("referral create failed");
      const referral = (await res.json()) as Referral;
      setReferrals((previous) => [referral, ...previous]);
      setReferralJobTitle("");
    } catch {
      showBanner("nextjob.network.detail.createFailed");
    } finally {
      setIsCreatingReferral(false);
    }
  };

  const transitionReferral = async (
    referralId: string,
    status: Referral["status"],
  ) => {
    try {
      const res = await fetch("/api/nextjob/network/referrals/transition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ referralId, status }),
      });
      if (!res.ok) throw new Error("transition failed");
      const updated = (await res.json()) as Referral;
      setReferrals((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      showBanner("nextjob.network.referrals.transitionFailed");
    }
  };

  const draftOutreach = async (
    referral: Referral,
    requestedTone: "warm" | "direct" | "formal",
  ) => {
    draftReferralIdRef.current = referral.id;
    setActiveReferralId(referral.id);
    setIsDrafting(true);
    const referralId = referral.id;
    try {
      const res = await fetch("/api/nextjob/network/referrals/draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          referralId: referral.id,
          language: resolvedLocale,
          tone: requestedTone,
        }),
        signal: requestSignal(),
      });
      if (!res.ok) throw new Error("draft failed");
      const payload = (await res.json()) as { draft: string };
      if (draftReferralIdRef.current === referralId) {
        setDraftText(payload.draft);
      }
    } catch {
      if (draftReferralIdRef.current === referralId) {
        showBanner("nextjob.network.detail.draftFailed");
      }
    } finally {
      if (draftReferralIdRef.current === referralId) {
        setIsDrafting(false);
      }
    }
  };

  const copyDraft = async () => {
    if (draftText.length === 0) return;
    try {
      await navigator.clipboard.writeText(draftText);
      toast.add({
        title: t("nextjob.network.detail.copied"),
        type: "success",
      });
    } catch {
      toast.add({
        title: t("nextjob.network.detail.copyFailed"),
        type: "error",
      });
    }
  };

  const referralStepIndex = (status: Referral["status"]): number => {
    const index = REFERRAL_STEP_ORDER.indexOf(status);
    return index === -1 ? REFERRAL_STEP_ORDER.length - 1 : index;
  };

  const detailReferrals = detailContact
    ? (referralsByContact.get(detailContact.id) ?? [])
    : [];

  const activeReferral = activeReferralId
    ? (referrals.find((item) => item.id === activeReferralId) ?? null)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <DashboardHeader>
        <div className="flex flex-col gap-1">
          <DashboardHeaderTitle>
            {t("nextjob.network.workspace.pageTitle")}
          </DashboardHeaderTitle>
          <DashboardHeaderDescription>
            {t("nextjob.network.workspace.pageSubtitle")}
          </DashboardHeaderDescription>
        </div>
      </DashboardHeader>
      {errorBanner && (
        <Alert role="alert" variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{errorBanner}</span>
            <Button
              aria-label={t("nextjob.network.workspace.dismiss")}
              size="icon-xs"
              variant="ghost"
              onClick={() => setErrorBanner(null)}
            >
              <Icons.X />
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("nextjob.network.contacts.title")}</CardTitle>
          <CardDescription>
            {t("nextjob.network.contacts.subtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InputGroup className="w-full max-w-64">
              <InputGroupAddon align="inline-start">
                <Icons.Search />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={t("nextjob.network.contacts.searchAria")}
                placeholder={t("nextjob.network.contacts.searchPlaceholder")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
            <Button onClick={openAddDialog}>
              <Icons.Plus data-icon="inline-start" />
              {t("nextjob.network.contacts.add")}
            </Button>
          </div>

          {filteredContacts.length === 0 ? (
            <Empty className="border py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icons.UsersRound />
                </EmptyMedia>
                <EmptyTitle>
                  {t("nextjob.network.contacts.emptyTitle")}
                </EmptyTitle>
                <EmptyDescription>
                  {t("nextjob.network.contacts.emptyDesc")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredContacts.map((contact) => {
                const contactReferrals =
                  referralsByContact.get(contact.id) ?? [];
                return (
                  <li key={contact.id}>
                    <Card className="h-full">
                      <CardContent className="flex h-full flex-col gap-3">
                        <div className="flex items-center gap-3">
                          <Avatar className="size-9">
                            <AvatarFallback>
                              {getContactInitials(contact.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <p className="text-foreground truncate text-sm font-medium">
                              {contact.name}
                            </p>
                            <p className="text-muted-foreground truncate text-xs">
                              {[contact.role, contact.company]
                                .filter(Boolean)
                                .join(" · ") ||
                                t(
                                  "nextjob.network.contacts.relationshipColumn",
                                )}
                            </p>
                          </div>
                          <Badge variant="secondary">
                            {contact.relationship}
                          </Badge>
                        </div>

                        <div className="text-muted-foreground text-2xs flex flex-wrap gap-2">
                          {contactReferrals.length > 0 && (
                            <span className="tabular-nums">
                              {t("nextjob.network.contacts.referralsCount", {
                                count: contactReferrals.length,
                              })}
                            </span>
                          )}
                        </div>

                        <div className="mt-auto flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openDetail(contact)}
                          >
                            {t("nextjob.network.contacts.openDetails")}
                          </Button>
                          <div className="ms-auto flex items-center gap-1">
                            <Button
                              aria-label={t("nextjob.network.contacts.edit")}
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => openEditDialog(contact)}
                            >
                              <Icons.Edit />
                            </Button>
                            <Button
                              aria-label={t("nextjob.network.contacts.delete")}
                              size="icon-sm"
                              variant="ghost"
                              onClick={() => setDeletingContact(contact)}
                            >
                              <Icons.Trash />
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("nextjob.network.referrals.title")}</CardTitle>
          <CardDescription>
            {t("nextjob.network.referrals.subtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {referrals.length === 0 ? (
            <Empty className="border py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Icons.Send />
                </EmptyMedia>
                <EmptyTitle>
                  {t("nextjob.network.referrals.emptyTitle")}
                </EmptyTitle>
                <EmptyDescription>
                  {t("nextjob.network.referrals.emptyDesc")}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            referrals.map((referral) => {
              const contact = contactById.get(referral.contactId);
              const currentStep = referralStepIndex(referral.status);
              const terminal =
                referral.status === "accepted" ||
                referral.status === "declined";
              return (
                <div key={referral.id} className="rounded-lg border p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <p className="text-foreground text-sm font-medium">
                      {contact?.name ??
                        t("nextjob.network.contacts.nameColumn")}
                    </p>
                    {referral.jobTitle && (
                      <span className="text-muted-foreground text-xs">
                        {t("nextjob.network.detail.referralFor", {
                          role: referral.jobTitle,
                          company: referral.company ?? "",
                        })}
                      </span>
                    )}
                    {terminal && (
                      <Badge
                        variant={
                          referral.status === "accepted"
                            ? "default"
                            : "destructive"
                        }
                      >
                        {t(REFERRAL_STATUS_KEYS[referral.status])}
                      </Badge>
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            aria-label={t(
                              "nextjob.network.referrals.actionsAria",
                            )}
                            className="ms-auto"
                            size="icon-sm"
                            variant="ghost"
                          >
                            <Icons.Ellipsis />
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end">
                        {referral.status === "draft" && (
                          <DropdownMenuItem
                            onClick={() =>
                              void transitionReferral(referral.id, "sent")
                            }
                          >
                            {t("nextjob.network.referrals.markSent")}
                          </DropdownMenuItem>
                        )}
                        {referral.status === "sent" && (
                          <DropdownMenuItem
                            onClick={() =>
                              void transitionReferral(referral.id, "replied")
                            }
                          >
                            {t("nextjob.network.referrals.markReplied")}
                          </DropdownMenuItem>
                        )}
                        {(referral.status === "sent" ||
                          referral.status === "replied") && (
                          <>
                            <DropdownMenuItem
                              onClick={() =>
                                void transitionReferral(referral.id, "accepted")
                              }
                            >
                              {t("nextjob.network.referrals.markAccepted")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                void transitionReferral(referral.id, "declined")
                              }
                            >
                              {t("nextjob.network.referrals.markDeclined")}
                            </DropdownMenuItem>
                          </>
                        )}
                        <DropdownMenuItem
                          onClick={() => {
                            const targetContact = contactById.get(
                              referral.contactId,
                            );
                            if (targetContact) {
                              openDetail(targetContact);
                            }
                            setActiveReferralId(referral.id);
                            draftReferralIdRef.current = referral.id;
                            setDraftText(referral.outreachDraft ?? "");
                            if (!referral.outreachDraft) {
                              void draftOutreach(referral, draftTone);
                            }
                          }}
                        >
                          {t("nextjob.network.detail.draftCta")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  <Stepper aria-label={t("nextjob.network.referrals.title")}>
                    {REFERRAL_STEP_ORDER.map((step, index) => {
                      const state =
                        terminal && index === REFERRAL_STEP_ORDER.length - 1
                          ? referral.status === "accepted"
                            ? "completed"
                            : "active"
                          : index < currentStep
                            ? "completed"
                            : index === currentStep
                              ? "active"
                              : undefined;
                      return (
                        <StepperItem
                          key={step}
                          className="flex-1"
                          current={state === "active"}
                          state={state}
                          step={index + 1}
                        >
                          <StepperTrigger>
                            <StepperIndicator />
                            <div className="flex flex-col">
                              <StepperTitle>
                                {t(
                                  REFERRAL_STEP_KEYS[
                                    step as keyof typeof REFERRAL_STEP_KEYS
                                  ],
                                )}
                              </StepperTitle>
                            </div>
                          </StepperTrigger>
                          {index < REFERRAL_STEP_ORDER.length - 1 && (
                            <StepperSeparator />
                          )}
                        </StepperItem>
                      );
                    })}
                  </Stepper>

                  {referral.sentAt && (
                    <p className="text-muted-foreground mt-2 text-xs tabular-nums">
                      {new Date(referral.sentAt).toLocaleDateString(
                        resolvedLocale,
                      )}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Add / edit contact dialog */}
      <Dialog open={isContactDialogOpen} onOpenChange={setIsContactDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingContact
                ? t("nextjob.network.contacts.dialogEditTitle")
                : t("nextjob.network.contacts.dialogAddTitle")}
            </DialogTitle>
            <DialogDescription>
              {t("nextjob.network.contacts.dialogDesc")}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="contact-name">
                {t("nextjob.network.contacts.nameLabel")}
              </FieldLabel>
              <Input
                id="contact-name"
                placeholder={t("nextjob.network.contacts.namePlaceholder")}
                value={contactForm.name}
                onChange={(event) =>
                  setContactForm((previous) => ({
                    ...previous,
                    name: event.target.value,
                  }))
                }
              />
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="contact-company">
                  {t("nextjob.network.contacts.companyLabel")}
                </FieldLabel>
                <Input
                  id="contact-company"
                  placeholder={t("nextjob.network.contacts.companyPlaceholder")}
                  value={contactForm.company}
                  onChange={(event) =>
                    setContactForm((previous) => ({
                      ...previous,
                      company: event.target.value,
                    }))
                  }
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="contact-role">
                  {t("nextjob.network.contacts.roleLabel")}
                </FieldLabel>
                <Input
                  id="contact-role"
                  placeholder={t("nextjob.network.contacts.rolePlaceholder")}
                  value={contactForm.role}
                  onChange={(event) =>
                    setContactForm((previous) => ({
                      ...previous,
                      role: event.target.value,
                    }))
                  }
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="contact-email">
                {t("nextjob.network.contacts.emailLabel")}
              </FieldLabel>
              <Input
                id="contact-email"
                placeholder={t("nextjob.network.contacts.emailPlaceholder")}
                type="email"
                value={contactForm.email}
                onChange={(event) =>
                  setContactForm((previous) => ({
                    ...previous,
                    email: event.target.value,
                  }))
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="contact-relationship">
                {t("nextjob.network.contacts.relationshipLabel")}
              </FieldLabel>
              <Input
                id="contact-relationship"
                placeholder={t(
                  "nextjob.network.contacts.relationshipPlaceholder",
                )}
                value={contactForm.relationship}
                onChange={(event) =>
                  setContactForm((previous) => ({
                    ...previous,
                    relationship: event.target.value,
                  }))
                }
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="contact-notes">
                {t("nextjob.network.contacts.notesLabel")}
              </FieldLabel>
              <Textarea
                id="contact-notes"
                value={contactForm.notes}
                onChange={(event) =>
                  setContactForm((previous) => ({
                    ...previous,
                    notes: event.target.value,
                  }))
                }
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              disabled={isSavingContact || contactForm.name.trim().length === 0}
              onClick={() => void saveContact()}
            >
              {isSavingContact
                ? t("nextjob.network.contacts.saving")
                : t("nextjob.network.contacts.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog
        open={deletingContact !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingContact(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("nextjob.network.contacts.deleteTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("nextjob.network.contacts.deleteDesc", {
                name: deletingContact?.name ?? "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t("nextjob.network.contacts.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingContact}
              variant="destructive"
              onClick={() => void confirmDeleteContact()}
            >
              {t("nextjob.network.contacts.confirmDelete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Contact detail sheet — manual side flip (vendored sheet is physically sided) */}
      <Sheet
        open={detailContact !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDetailContact(null);
            detailContactIdRef.current = null;
          }
        }}
      >
        <SheetContent
          className="w-full overflow-y-auto sm:max-w-md"
          side={isArabic ? "left" : "right"}
        >
          <SheetHeader>
            <SheetTitle>{detailContact?.name}</SheetTitle>
            <SheetDescription>
              {[detailContact?.role, detailContact?.company]
                .filter(Boolean)
                .join(" · ")}
            </SheetDescription>
          </SheetHeader>

          <div className="flex flex-col gap-6 px-4 pb-8">
            <section aria-label={t("nextjob.network.detail.vouchHeading")}>
              <h3 className="text-foreground mb-1 text-sm font-medium">
                {t("nextjob.network.detail.vouchHeading")}
              </h3>
              <p className="text-muted-foreground mb-2 text-xs">
                {t("nextjob.network.detail.vouchDesc")}
              </p>
              {isLoadingVouch ? (
                <p className="text-muted-foreground text-xs">
                  <Icons.Loader2 className="me-1 inline size-3 animate-spin" />
                </p>
              ) : vouchMatches.length === 0 ? (
                <p className="text-muted-foreground text-xs">
                  {t("nextjob.network.detail.noVouch")}
                </p>
              ) : (
                <ul className="flex flex-col gap-1.5">
                  {vouchMatches.map((match) => (
                    <li key={match.claimId} className="flex items-center gap-2">
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Badge
                              className="focus-visible:ring-ring/40 max-w-full cursor-default focus-visible:ring-[3px] focus-visible:outline-none"
                              tabIndex={0}
                              aria-label={`${match.claimTitle} — ${match.matchReason}`}
                              variant="secondary"
                            >
                              <span className="truncate">
                                {match.claimTitle}
                              </span>
                            </Badge>
                          }
                        />
                        <TooltipContent>{match.matchReason}</TooltipContent>
                      </Tooltip>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-label={t("nextjob.network.detail.referralsHeading")}>
              <h3 className="text-foreground mb-2 text-sm font-medium">
                {t("nextjob.network.detail.referralsHeading")}
              </h3>
              {detailReferrals.length === 0 ? (
                <p className="text-muted-foreground mb-3 text-xs">
                  {t("nextjob.network.detail.noReferrals")}
                </p>
              ) : (
                <Timeline>
                  {detailReferrals.map((referral) => (
                    <TimelineItem key={referral.id}>
                      <TimelineDot
                        className={
                          referral.status === "accepted"
                            ? "bg-primary"
                            : undefined
                        }
                      />
                      <TimelineHeader>
                        <TimelineTitle>
                          {t(REFERRAL_STATUS_KEYS[referral.status])}
                        </TimelineTitle>
                        <TimelineDate dateTime={referral.createdAt}>
                          {new Date(referral.createdAt).toLocaleDateString(
                            resolvedLocale,
                          )}
                        </TimelineDate>
                      </TimelineHeader>
                      {referral.jobTitle && (
                        <TimelineContent>
                          {t("nextjob.network.detail.referralFor", {
                            role: referral.jobTitle,
                            company: referral.company ?? "",
                          })}
                        </TimelineContent>
                      )}
                    </TimelineItem>
                  ))}
                </Timeline>
              )}

              <div className="mt-4 flex flex-col gap-2 rounded-lg border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <Field>
                    <FieldLabel htmlFor="referral-role">
                      {t("nextjob.network.detail.jobTitleLabel")}
                    </FieldLabel>
                    <Input
                      id="referral-role"
                      placeholder={t(
                        "nextjob.network.detail.jobTitlePlaceholder",
                      )}
                      value={referralJobTitle}
                      onChange={(event) =>
                        setReferralJobTitle(event.target.value)
                      }
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="referral-company">
                      {t("nextjob.network.detail.companyLabel")}
                    </FieldLabel>
                    <Input
                      id="referral-company"
                      placeholder={t(
                        "nextjob.network.detail.companyPlaceholder",
                      )}
                      value={referralCompany}
                      onChange={(event) =>
                        setReferralCompany(event.target.value)
                      }
                    />
                  </Field>
                </div>
                <Button
                  disabled={isCreatingReferral || !detailContact}
                  size="sm"
                  onClick={() => {
                    if (detailContact) void createReferral(detailContact);
                  }}
                >
                  {isCreatingReferral
                    ? t("nextjob.network.detail.creating")
                    : t("nextjob.network.detail.createReferral")}
                </Button>
              </div>
            </section>

            <section aria-label={t("nextjob.network.detail.draftHeading")}>
              <h3 className="text-foreground mb-2 text-sm font-medium">
                {t("nextjob.network.detail.draftHeading")}
              </h3>
              <div className="mb-2 flex items-center gap-2">
                <Select
                  value={draftTone}
                  onValueChange={(value) =>
                    setDraftTone(value as "warm" | "direct" | "formal")
                  }
                >
                  <SelectTrigger
                    aria-label={t("nextjob.network.detail.toneSelectLabel")}
                    className="w-32"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="warm">
                      {t("nextjob.network.detail.toneWarm")}
                    </SelectItem>
                    <SelectItem value="direct">
                      {t("nextjob.network.detail.toneDirect")}
                    </SelectItem>
                    <SelectItem value="formal">
                      {t("nextjob.network.detail.toneFormal")}
                    </SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  disabled={isDrafting || detailReferrals.length === 0}
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = activeReferral ?? detailReferrals[0];
                    if (target) void draftOutreach(target, draftTone);
                  }}
                >
                  {isDrafting
                    ? t("nextjob.network.detail.drafting")
                    : t("nextjob.network.detail.draftCta")}
                </Button>
              </div>
              {activeReferral && (
                <>
                  <p className="text-muted-foreground mb-2 text-xs">
                    {t("nextjob.network.detail.draftHint")}
                  </p>
                  <Textarea
                    aria-label={t("nextjob.network.detail.draftHeading")}
                    className="min-h-40"
                    value={draftText}
                    onChange={(event) => setDraftText(event.target.value)}
                    onKeyDown={(event) => {
                      if (
                        (event.metaKey || event.ctrlKey) &&
                        event.key === "Enter"
                      ) {
                        event.preventDefault();
                        void copyDraft();
                      }
                    }}
                  />
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-muted-foreground text-2xs flex items-center gap-1">
                      {t("nextjob.network.detail.submitHintCombo")}
                    </span>
                    <Button
                      disabled={draftText.length === 0}
                      size="sm"
                      onClick={() => void copyDraft()}
                    >
                      <Icons.Copy data-icon="inline-start" />
                      {t("nextjob.network.detail.copy")}
                    </Button>
                  </div>
                </>
              )}
            </section>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
};

export const NetworkWorkspaceSkeleton = () => {
  const { t } = useTranslation("dashboard");
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle as="h2">{t("nextjob.network.contacts.title")}</CardTitle>
          <CardDescription>
            {t("nextjob.network.contacts.subtitle")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="bg-muted/40 h-28 animate-pulse rounded-lg border"
            />
          ))}
        </CardContent>
      </Card>
    </div>
  );
};
