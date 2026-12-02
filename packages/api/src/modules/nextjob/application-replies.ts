import * as z from "zod";

import { HttpStatusCode } from "@workspace/shared/constants";
import { HttpException } from "@workspace/shared/utils";

import { pilotReplyCommitmentSchema } from "../../schema/nextjob";
import { assertResourceOwnership, getUserStore } from "./store";

import type {
  applicationReplyPayloadSchema,
  replyTrackingSchema,
} from "../../schema/nextjob";
import type { ApplicationItem } from "./store";

type ReplyTracking = z.infer<typeof replyTrackingSchema>;
type ReplyEntry = ReplyTracking["entries"][number];
type ReplyChange = z.infer<typeof applicationReplyPayloadSchema>;

const pilotCommitments = z.record(z.string(), pilotReplyCommitmentSchema);

/** Role IDs only. The owner records dates agreed with employers in the private pilot. */
export function getPilotReply(
  application: ApplicationItem,
): ApplicationItem["pilotReply"] {
  const raw = process.env.NEXTJOB_PILOT_REPLY_COMMITMENTS;
  if (!raw) return undefined;
  try {
    const parsed = pilotCommitments.safeParse(JSON.parse(raw));
    const commitment =
      parsed.success && Object.hasOwn(parsed.data, application.jobId)
        ? parsed.data[application.jobId]
        : undefined;
    if (commitment)
      return {
        commitment: application.replyTracking?.pilotOptIn ? commitment : null,
      };
  } catch {
    // Invalid or absent role commitments must never create a promise.
  }
  return undefined;
}

function trackingFor(application: ApplicationItem): ReplyTracking {
  return (application.replyTracking ??= {
    entries: [],
    personalReminder: null,
    association: null,
    pilotOptIn: false,
  });
}

export function saveApplicationReply(
  userId: string,
  change: ReplyChange,
): ApplicationItem {
  const store = getUserStore(userId);
  const application = store.applications.find(
    (app) => app.id === change.applicationId,
  );
  if (!application)
    throw new HttpException(HttpStatusCode.NOT_FOUND, {
      message: "Application not found.",
    });
  assertResourceOwnership(userId, application.userId, "application");
  const tracking = trackingFor(application);
  switch (change.action) {
    case "claim": {
      if (tracking.entries.some((entry) => entry.id === change.deliveryId))
        break;
      const pending = store.pendingEmployerReplies.find(
        (entry) => entry.id === change.deliveryId,
      );
      if (
        store.applications.some(
          (app) =>
            app.id !== application.id &&
            app.replyTracking?.entries.some(
              (entry) => entry.id === change.deliveryId,
            ),
        )
      )
        throw new HttpException(HttpStatusCode.CONFLICT, {
          message: "Delivery already linked.",
        });
      if (!pending)
        throw new HttpException(HttpStatusCode.NOT_FOUND, {
          message: "Pending delivery not found.",
        });
      const { externalId, organizationId, role: _role, ...entry } = pending;
      tracking.entries.unshift(entry);
      tracking.association = {
        provider: pending.origin,
        externalId,
        verifiedOrganizationId: organizationId,
      };
      store.pendingEmployerReplies = store.pendingEmployerReplies.filter(
        (item) => item.id !== change.deliveryId,
      );
      break;
    }
    case "associate":
      tracking.association = change.association;
      break;
    case "remind":
      tracking.personalReminder = change.reminder;
      break;
    case "pilotConsent":
      if (change.optedIn && !getPilotReply(application))
        throw new HttpException(HttpStatusCode.BAD_REQUEST, {
          message: "This role has no pilot commitment.",
        });
      tracking.pilotOptIn = change.optedIn;
      break;
    case "add":
    case "correct": {
      const entry = tracking.entries.find((item) => item.id === change.id);
      const fields = {
        kind: change.kind,
        occurredAt: change.occurredAt,
        deadline: change.deadline,
        source: change.source,
      };
      if (change.action === "add") {
        // An add retry after a correction must never undo that correction.
        if (!entry)
          tracking.entries.unshift({
            ...fields,
            id: change.id,
            origin: "candidate",
            revision: 1,
          });
      } else {
        if (entry?.origin !== "candidate")
          throw new HttpException(HttpStatusCode.NOT_FOUND, {
            message: "Candidate entry not found on this application.",
          });
        if (
          entry.kind === fields.kind &&
          entry.occurredAt === fields.occurredAt &&
          entry.source === fields.source &&
          entry.deadline?.at === fields.deadline?.at &&
          entry.deadline?.timeZone === fields.deadline?.timeZone
        )
          break;
        if (entry.revision !== change.revision)
          throw new HttpException(HttpStatusCode.CONFLICT, {
            message: "This entry changed. Reload before correcting it.",
          });
        Object.assign(entry, fields, { revision: entry.revision + 1 });
      }
      break;
    }
  }
  application.updatedAt = new Date().toISOString();
  return { ...application, pilotReply: getPilotReply(application) };
}

export function recordImportedReply(
  application: ApplicationItem,
  entry: ReplyEntry,
): void {
  const tracking = trackingFor(application);
  if (!tracking.entries.some((existing) => existing.id === entry.id))
    tracking.entries.unshift(entry);
}

export function activeReplyInvitation(
  application: ApplicationItem,
): ReplyEntry | undefined {
  if (["Rejected", "Withdrawn", "Offer"].includes(application.uiStatus))
    return undefined;
  const lastDecision = application.replyTracking?.entries
    .filter((item) => item.kind === "invitation" || item.kind === "rejection")
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))[0];
  return lastDecision?.kind === "invitation" ? lastDecision : undefined;
}

export function outstandingReminder(
  application: ApplicationItem,
): string | undefined {
  if (["Rejected", "Withdrawn", "Offer"].includes(application.uiStatus))
    return undefined;
  const entries = application.replyTracking?.entries ?? [];
  const upcoming = [
    application.replyTracking?.personalReminder?.at,
    ...entries
      .filter((entry) => entry.kind === "reply")
      .map((entry) => entry.deadline?.at),
  ];
  if (!entries.some((entry) => entry.kind !== "receipt")) {
    upcoming.push(getPilotReply(application)?.commitment?.at);
  }
  return upcoming
    .filter((at): at is string => Boolean(at && Date.parse(at) <= Date.now()))
    .sort((a, b) => Date.parse(a) - Date.parse(b))[0];
}
