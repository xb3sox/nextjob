import { EmailTemplate } from "@workspace/email";
import { sendEmail } from "@workspace/email/server";
import { getLocaleFromRequest } from "@workspace/i18n/server";
import { logger } from "@workspace/shared/logger";

import { generateName } from "../../lib/utils";
import { DatabaseHooks } from "../types";

type CreateHooks = NonNullable<NonNullable<DatabaseHooks["user"]>["create"]>;
type CreatedUser = Parameters<NonNullable<CreateHooks["after"]>>[0];

/** The part of Better Auth's endpoint context this hook reads. */
interface HookContext {
  request?: Request;
  context?: {
    /** Better Auth's runner: `backgroundTasks.handler` if set, else fire and forget. */
    runInBackground?: (task: Promise<unknown>) => void;
  };
}

export const create = {
  before: async (user) => {
    const name = user.name?.trim() || generateName(user.email);

    return {
      data: {
        ...user,
        name,
      },
    };
  },
  /**
   * The welcome email. A user row is created once per account, so this is
   * the one place it goes out. Guest (anonymous) accounts have no real
   * address and are skipped. The send runs in the background, so sign-up
   * (and the verification email queued after this hook) never waits on it,
   * and a failed send is logged, never thrown.
   */
  after: async (user: CreatedUser, context?: HookContext | null) => {
    if (isAnonymous(user)) {
      return;
    }

    // Links come from the configured URL only: the request's Host header
    // can be forged and would point the email at someone else's site.
    const origin = getAppOrigin();
    if (!origin) {
      logger.warn("Welcome email skipped: no app URL configured");
      return;
    }

    const task = sendEmail({
      to: user.email,
      template: EmailTemplate.WELCOME,
      locale: getLocaleFromRequest(context?.request),
      variables: {
        roleUrl: new URL("/dashboard/jobs", origin).toString(),
        cvUrl: new URL("/dashboard/career", origin).toString(),
      },
    }).catch(() => {
      // sendEmail already logged a safe error (no address, no provider text).
    });

    const runInBackground = context?.context?.runInBackground;
    if (runInBackground) {
      runInBackground(task);
      return;
    }
    await task;
  },
} satisfies CreateHooks;

const isAnonymous = (user: CreatedUser): boolean =>
  "isAnonymous" in user && user.isAnonymous === true;

/** The web app's origin, from the configured URL; null when unset or invalid. */
const getAppOrigin = (): string | null => {
  const configured = process.env.URL?.trim();
  if (!configured) {
    return null;
  }
  try {
    return new URL(configured).origin;
  } catch {
    return null;
  }
};
