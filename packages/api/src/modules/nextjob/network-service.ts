import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { canUseAiAnalysis } from "./privacy-service";
import { listAllUserStores } from "./store";
import {
  assertResourceOwnership,
  createId,
  getUserStore,
  normalizeToken,
} from "./store";

import type {
  createReferralRequestPayloadSchema,
  generateOutreachDraftPayloadSchema,
  registerPushDevicePayloadSchema,
  transitionReferralPayloadSchema,
  updateNotificationPreferencesPayloadSchema,
  upsertNetworkContactPayloadSchema,
} from "../../schema/nextjob";
import type {
  NetworkContactItem,
  NotificationState,
  PushDeviceItem,
  ReferralRequestItem,
} from "./store";
import type * as z from "zod";

type ReferralStatus = ReferralRequestItem["status"];
type OutreachLanguage = z.infer<
  typeof generateOutreachDraftPayloadSchema
>["language"];
type OutreachTone = z.infer<typeof generateOutreachDraftPayloadSchema>["tone"];

/**
 * Legal referral status transitions (Networking CRM P1).
 * `accepted` / `declined` are terminal states; `draft` must be sent before a
 * contact can respond, and a response must be recorded before a final verdict.
 */
const REFERRAL_LEGAL_TRANSITIONS: Record<ReferralStatus, ReferralStatus[]> = {
  draft: ["sent"],
  sent: ["replied", "accepted", "declined"],
  replied: ["accepted", "declined"],
  accepted: [],
  declined: [],
};

const DIGEST_DASHBOARD_URL_FALLBACK = "http://localhost:3000";

// ---------------------------------------------------------------------------
// Networking CRM: contacts
// ---------------------------------------------------------------------------

export const listContacts = (userId: string): NetworkContactItem[] => {
  const store = getUserStore(userId);
  return store.contacts;
};

export const upsertContact = (
  userId: string,
  payload: z.input<typeof upsertNetworkContactPayloadSchema>,
): NetworkContactItem => {
  const store = getUserStore(userId);
  const now = new Date().toISOString();

  if (payload.id) {
    const existing = store.contacts.find(
      (contact) => contact.id === payload.id,
    );
    if (!existing) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.notFound",
        message: "Network contact not found.",
      });
    }
    assertResourceOwnership(userId, existing.userId, "network contact");

    existing.name = payload.name;
    existing.company = payload.company ?? null;
    existing.role = payload.role ?? null;
    existing.email = payload.email ?? null;
    existing.relationship = payload.relationship ?? "connection";
    existing.notes = payload.notes ?? null;
    existing.linkedApplicationIds = payload.linkedApplicationIds ?? [];
    existing.updatedAt = now;
    return existing;
  }

  const created: NetworkContactItem = {
    id: createId("contact"),
    userId,
    name: payload.name,
    company: payload.company ?? null,
    role: payload.role ?? null,
    email: payload.email ?? null,
    relationship: payload.relationship ?? "connection",
    notes: payload.notes ?? null,
    linkedApplicationIds: payload.linkedApplicationIds ?? [],
    createdAt: now,
    updatedAt: now,
  };
  store.contacts.unshift(created);
  return created;
};

/**
 * Deletes a contact and every referral request that references it so no
 * dangling referral can point at a removed relationship.
 */
export const deleteContact = (userId: string, contactId: string): boolean => {
  const store = getUserStore(userId);
  const existingIndex = store.contacts.findIndex(
    (contact) => contact.id === contactId,
  );

  if (existingIndex < 0) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Network contact not found.",
    });
  }

  const contact = store.contacts[existingIndex];
  if (!contact) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Network contact not found.",
    });
  }
  assertResourceOwnership(userId, contact.userId, "network contact");

  store.contacts.splice(existingIndex, 1);
  store.referrals = store.referrals.filter(
    (referral) => referral.contactId !== contactId,
  );
  return true;
};

// ---------------------------------------------------------------------------
// Networking CRM: referral requests
// ---------------------------------------------------------------------------

export const listReferrals = (userId: string): ReferralRequestItem[] => {
  const store = getUserStore(userId);
  return [...store.referrals].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
};

export const createReferralRequest = (
  userId: string,
  payload: z.infer<typeof createReferralRequestPayloadSchema>,
): ReferralRequestItem => {
  const store = getUserStore(userId);
  const now = new Date().toISOString();

  const contact = store.contacts.find((item) => item.id === payload.contactId);
  if (!contact) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Network contact not found.",
    });
  }
  assertResourceOwnership(userId, contact.userId, "network contact");

  // Default the referral target from the linked application's job snapshot
  // when one is provided; fall back to the explicit payload fields otherwise.
  let jobTitle = payload.jobTitle ?? null;
  let company = payload.company ?? null;
  if (payload.applicationId) {
    const application = store.applications.find(
      (item) => item.id === payload.applicationId,
    );
    if (!application) {
      throw new HttpException(HttpStatusCode.NOT_FOUND, {
        code: "error.notFound",
        message: "Linked application not found.",
      });
    }
    assertResourceOwnership(userId, application.userId, "application");
    jobTitle = jobTitle ?? application.roleTitle;
    company = company ?? application.company;
  }

  const referral: ReferralRequestItem = {
    id: createId("ref"),
    userId,
    contactId: contact.id,
    applicationId: payload.applicationId ?? null,
    status: "draft",
    outreachDraft: null,
    jobTitle,
    company,
    sentAt: null,
    respondedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  store.referrals.unshift(referral);
  return referral;
};

export const transitionReferral = (
  userId: string,
  payload: z.infer<typeof transitionReferralPayloadSchema>,
): ReferralRequestItem => {
  const store = getUserStore(userId);
  const referral = store.referrals.find(
    (item) => item.id === payload.referralId,
  );

  if (!referral) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Referral request not found.",
    });
  }
  assertResourceOwnership(userId, referral.userId, "referral request");

  const legalTargets = REFERRAL_LEGAL_TRANSITIONS[referral.status];
  if (!legalTargets.includes(payload.status)) {
    throw new HttpException(HttpStatusCode.BAD_REQUEST, {
      code: "error.invalidTransition",
      message: `Illegal referral transition ${referral.status} -> ${payload.status}.`,
    });
  }

  const now = new Date().toISOString();
  referral.status = payload.status;
  if (payload.status === "sent") {
    referral.sentAt = now;
  }
  if (
    payload.status === "replied" ||
    payload.status === "accepted" ||
    payload.status === "declined"
  ) {
    referral.respondedAt = now;
  }
  referral.updatedAt = now;
  return referral;
};

// ---------------------------------------------------------------------------
// Networking CRM: outreach drafts (deterministic first, consent-gated AI)
// ---------------------------------------------------------------------------

const findClaimHighlight = (userId: string): string | null => {
  const store = getUserStore(userId);
  const verifiedClaims = store.claims.filter(
    (claim) => claim.verificationStatus === "verified",
  );
  // Prefer a verified experience/achievement claim; fall back to any verified
  // claim so the deterministic template can always mention concrete evidence.
  const claim =
    verifiedClaims.find((item) => item.category === "experience") ??
    verifiedClaims[0];
  if (!claim) {
    return null;
  }
  return claim.organization
    ? `${claim.title} at ${claim.organization}`
    : claim.title;
};

const buildDeterministicOutreachDraft = (params: {
  language: OutreachLanguage;
  tone: OutreachTone;
  contactName: string;
  contactRole: string | null;
  contactCompany: string | null;
  jobTitle: string | null;
  company: string | null;
  claimHighlight: string | null;
}): string => {
  const {
    language,
    tone,
    contactName,
    contactRole,
    contactCompany,
    jobTitle,
    company,
    claimHighlight,
  } = params;

  const contactTitle = contactRole ? `${contactRole} ` : "";
  const targetJobEn = jobTitle ?? "the open role";
  const targetJobAr = jobTitle ?? "الوظيفة المفتوحة";
  const targetJobEs = jobTitle ?? "la posición abierta";
  const targetCompany = company ?? contactCompany ?? "your team";
  const highlight =
    claimHighlight ?? "my recent hands-on engineering experience";
  const referralCompany = company ?? contactCompany ?? targetCompany;

  if (language === "ar") {
    const opener =
      tone === "formal"
        ? `السلام عليكم ${contactTitle}${contactName}،`
        : tone === "direct"
          ? `مرحباً ${contactName}،`
          : `مرحباً ${contactName}، أتمنى أن تكون بخير.`;
    return [
      opener,
      `أرى ${targetJobAr} في ${targetCompany} وأعتقد أن خبرتي مؤهلة لها تماماً.`,
      `أبرز إنجاز موثق لدي: ${highlight}.`,
      referralCompany === targetCompany
        ? `هل يمكنك إحالتي لهذه الوظيفة؟`
        : `بما أنك تعمل في ${referralCompany}، هل يمكنك إحالتي لهذه الوظيفة في ${targetCompany}؟`,
      `شكراً جزيلاً على وقتك ومساعدتك.`,
    ].join(" ");
  }

  if (language === "es") {
    const opener =
      tone === "formal"
        ? `Estimado/a ${contactName}:`
        : tone === "direct"
          ? `Hola ${contactName}:`
          : `Hola ${contactName}, espero que estés muy bien.`;
    return [
      opener,
      `He visto ${targetJobEs} en ${targetCompany} y creo que mi experiencia encaja muy bien.`,
      `Un punto destacado verificado de mi trayectoria: ${highlight}.`,
      referralCompany === targetCompany
        ? `¿Podrías recomendarme para esta posición?`
        : `Como trabajas en ${referralCompany}, ¿podrías recomendarme para esta posición en ${targetCompany}?`,
      `Muchas gracias por tu tiempo y ayuda.`,
    ].join(" ");
  }

  const opener =
    tone === "formal"
      ? `Dear ${contactName},`
      : tone === "direct"
        ? `Hi ${contactName},`
        : `Hi ${contactName}, I hope you are doing well.`;
  return [
    opener,
    `I came across ${targetJobEn} at ${targetCompany} and believe I would be a strong fit.`,
    `A verified highlight from my work: ${highlight}.`,
    referralCompany === targetCompany
      ? `Would you be open to referring me for this role?`
      : `Since you work at ${referralCompany}, would you be open to referring me for this role at ${targetCompany}?`,
    `Thank you so much for your time and help.`,
  ].join(" ");
};

/**
 * Structural type of the AI provider hook. The concrete implementation is
 * added to `./ai-provider` separately; importing dynamically keeps the
 * deterministic path (and this module) loadable regardless of provider state.
 */
interface OutreachDraftProvider {
  generateOutreachDraftText?: (input: {
    locale: OutreachLanguage;
    tone: OutreachTone;
    contactName: string;
    contactRole?: string | null;
    contactCompany?: string | null;
    jobTitle?: string | null;
    company?: string | null;
    claimHighlights: string;
  }) => Promise<string | null>;
}

export const generateOutreachDraft = async (
  userId: string,
  payload: z.input<typeof generateOutreachDraftPayloadSchema>,
): Promise<{ draft: string; aiRefined: boolean }> => {
  const store = getUserStore(userId);
  const referral = store.referrals.find(
    (item) => item.id === payload.referralId,
  );

  if (!referral) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Referral request not found.",
    });
  }
  assertResourceOwnership(userId, referral.userId, "referral request");

  const contact = store.contacts.find((item) => item.id === referral.contactId);
  if (!contact) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Referral contact no longer exists.",
    });
  }

  const claimHighlight = findClaimHighlight(userId);

  // Deterministic-first: a usable template is ALWAYS produced, then refined by
  // the AI provider only when the candidate granted `aiAnalysisConsent`.
  let draft = buildDeterministicOutreachDraft({
    language: payload.language ?? "en",
    tone: payload.tone ?? "warm",
    contactName: contact.name,
    contactRole: contact.role,
    contactCompany: contact.company,
    jobTitle: referral.jobTitle,
    company: referral.company,
    claimHighlight,
  });
  let aiRefined = false;

  if (await canUseAiAnalysis(userId)) {
    try {
      const provider = (await import("./ai-provider")) as OutreachDraftProvider;
      if (provider.generateOutreachDraftText) {
        const aiDraft = await provider.generateOutreachDraftText({
          locale: payload.language ?? "en",
          tone: payload.tone ?? "warm",
          contactName: contact.name,
          contactRole: contact.role,
          contactCompany: contact.company,
          jobTitle: referral.jobTitle,
          company: referral.company,
          claimHighlights: claimHighlight ?? "",
        });
        if (aiDraft && aiDraft.trim().length > 0) {
          draft = aiDraft;
          aiRefined = true;
        }
      }
    } catch {
      // AI refinement is best-effort; the deterministic draft already exists.
    }
  }

  const now = new Date().toISOString();
  referral.outreachDraft = draft;
  referral.updatedAt = now;

  return { draft, aiRefined };
};

// ---------------------------------------------------------------------------
// Networking CRM: vouch matches
// ---------------------------------------------------------------------------

export interface VouchMatch {
  claimId: string;
  claimTitle: string;
  organization: string | null;
  matchReason: string;
}

/**
 * Verified claims that corroborate a contact's employer: the claim organization
 * matches the contact company (case-insensitive, punctuation-insensitive).
 */
export const findVouchMatches = (
  userId: string,
  contactId: string,
): VouchMatch[] => {
  const store = getUserStore(userId);
  const contact = store.contacts.find((item) => item.id === contactId);

  if (!contact) {
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      code: "error.notFound",
      message: "Network contact not found.",
    });
  }
  assertResourceOwnership(userId, contact.userId, "network contact");

  if (!contact.company) {
    return [];
  }
  const normalizedCompany = normalizeToken(contact.company);
  if (normalizedCompany.length === 0) {
    return [];
  }

  return store.claims
    .filter(
      (claim) =>
        claim.verificationStatus === "verified" &&
        claim.organization !== null &&
        normalizeToken(claim.organization) === normalizedCompany,
    )
    .map((claim) => ({
      claimId: claim.id,
      claimTitle: claim.title,
      organization: claim.organization,
      matchReason: `Vouched at ${contact.company}`,
    }));
};

// ---------------------------------------------------------------------------
// Notifications: push devices + preferences
// ---------------------------------------------------------------------------

export const registerPushDevice = (
  userId: string,
  payload: z.input<typeof registerPushDevicePayloadSchema>,
): PushDeviceItem => {
  const store = getUserStore(userId);
  const now = new Date().toISOString();

  // What the phone reports is kept apart from what the candidate chose in
  // settings: it is only a fallback, so registering a device (or a second
  // one, or traveling) never overrides an explicit preference.
  if (payload.timeZone) {
    store.notificationState.deviceTimeZone = payload.timeZone;
    store.notificationStateDirty = true;
  }
  if (payload.locale) {
    store.notificationState.deviceLocale = payload.locale;
    store.notificationStateDirty = true;
  }

  const existing = store.pushDevices.find(
    (device) => device.expoToken === payload.expoToken,
  );
  // Global-unique token owned by another account: reject instead of silently
  // hijacking the device (victim would stop receiving digests).
  const foreign = listAllUserStores().some(
    (candidate) =>
      candidate.userId !== userId &&
      candidate.pushDevices.some(
        (device) => device.expoToken === payload.expoToken,
      ),
  );
  if (!existing && foreign) {
    throw new HttpException(HttpStatusCode.CONFLICT, {
      code: "error.tokenAlreadyRegistered",
      message: "This push token is already registered to another account.",
    });
  }
  if (existing) {
    existing.platform = payload.platform ?? "mobile";
    existing.lastSeenAt = now;
    return existing;
  }

  const device: PushDeviceItem = {
    id: createId("dev"),
    userId,
    expoToken: payload.expoToken,
    platform: payload.platform ?? "mobile",
    lastSeenAt: now,
  };
  store.pushDevices.push(device);
  return device;
};

export const getNotificationState = (userId: string): NotificationState => {
  const store = getUserStore(userId);
  return store.notificationState;
};

export const updateNotificationPreferences = (
  userId: string,
  payload: z.infer<typeof updateNotificationPreferencesPayloadSchema>,
): NotificationState => {
  const store = getUserStore(userId);
  const state = store.notificationState;

  if (payload.digestEnabled !== undefined) {
    state.digestEnabled = payload.digestEnabled;
  }
  if (payload.pushEnabled !== undefined) {
    state.pushEnabled = payload.pushEnabled;
  }
  if (payload.quietHoursStart !== undefined) {
    state.quietHoursStart = payload.quietHoursStart;
  }
  if (payload.quietHoursEnd !== undefined) {
    state.quietHoursEnd = payload.quietHoursEnd;
  }
  if (payload.timeZone !== undefined) {
    state.timeZone = payload.timeZone;
  }
  if (payload.locale !== undefined) {
    state.locale = payload.locale;
  }
  store.notificationStateDirty = true;
  return state;
};

// ---------------------------------------------------------------------------
// Digest helpers shared with digest-service (kept here for template reuse)
// ---------------------------------------------------------------------------

export const getDigestDashboardUrl = (): string => {
  const configured = process.env.URL ?? process.env.NEXT_PUBLIC_URL;
  const base = configured?.trim() || DIGEST_DASHBOARD_URL_FALLBACK;
  return `${base.replace(/\/$/, "")}/dashboard`;
};
