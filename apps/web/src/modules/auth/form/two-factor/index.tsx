import { SecondFactor } from "@workspace/auth";

import { BackupCodeForm, BackupCodeCta } from "./backup-code";
import { TotpForm, TotpCta } from "./totp";

import type { FC } from "react";

export interface FormProps {
  readonly redirectTo?: string;
}

export interface CtaProps {
  readonly onFactorChange: (factor: SecondFactor) => void;
}

const TwoFactorForm: Record<SecondFactor, FC<FormProps>> = {
  [SecondFactor.TOTP]: TotpForm,
  [SecondFactor.BACKUP_CODE]: BackupCodeForm,
};

const TwoFactorCta: Record<SecondFactor, FC<CtaProps>> = {
  [SecondFactor.TOTP]: TotpCta,
  [SecondFactor.BACKUP_CODE]: BackupCodeCta,
};

export { TwoFactorForm, TwoFactorCta };
