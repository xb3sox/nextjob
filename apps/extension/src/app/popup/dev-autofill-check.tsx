/* eslint-disable i18next/no-literal-string -- developer-only tool */
/**
 * Development aid: fills a built-in sample of each supported ATS form in
 * memory and reports what the connector filled. It never touches a real
 * page. The popup loads it only when `import.meta.env.DEV` is true, so
 * production builds contain neither this module nor the sample forms.
 */
import { useState } from "react";

import { Alert, AlertDescription } from "@workspace/ui-web/alert";
import { Button } from "@workspace/ui-web/button";
import { ToggleGroup, ToggleGroupItem } from "@workspace/ui-web/toggle-group";

import {
  createAshbyConnector,
  createGreenhouseConnector,
  createIndeedConnector,
  createLeverConnector,
  createLinkedinConnector,
  createMockAshbyHtml,
  createMockGreenhouseHtml,
  createMockIndeedHtml,
  createMockLeverHtml,
  createMockLinkedinHtml,
  createMockWorkdayHtml,
  createWorkdayConnector,
} from "~/modules/connectors";

import type { CandidateProfile } from "~/modules/connectors";

const TARGETS = {
  greenhouse: {
    label: "Greenhouse",
    html: createMockGreenhouseHtml,
    connector: () => createGreenhouseConnector({ allowDuplicates: true }),
  },
  lever: {
    label: "Lever",
    html: createMockLeverHtml,
    connector: () => createLeverConnector({ allowDuplicates: true }),
  },
  workday: {
    label: "Workday",
    html: createMockWorkdayHtml,
    connector: () => createWorkdayConnector({ allowDuplicates: true }),
  },
  ashby: {
    label: "Ashby",
    html: createMockAshbyHtml,
    connector: () => createAshbyConnector({ allowDuplicates: true }),
  },
  linkedin: {
    label: "LinkedIn",
    html: createMockLinkedinHtml,
    connector: () => createLinkedinConnector({ allowDuplicates: true }),
  },
  indeed: {
    label: "Indeed",
    html: createMockIndeedHtml,
    connector: () => createIndeedConnector({ allowDuplicates: true }),
  },
} as const;

type Target = keyof typeof TARGETS;

const isTarget = (value: unknown): value is Target =>
  typeof value === "string" && value in TARGETS;

const SAMPLE_PROFILE: CandidateProfile = {
  firstName: "Sample",
  lastName: "Candidate",
  fullName: "Sample Candidate",
  email: "sample@example.org",
  phone: "+1 415 555 0100",
};

export default function DevAutofillCheck({
  profile,
}: {
  readonly profile: CandidateProfile | null;
}) {
  const [target, setTarget] = useState<Target>("greenhouse");
  const [report, setReport] = useState<string | null>(null);

  const run = async () => {
    const container = document.createElement("div");
    container.innerHTML = TARGETS[target].html();
    const result = await TARGETS[target].connector().fill(container, {
      jobId: `dev-${target}`,
      idempotencyKey: `dev-${Date.now()}`,
      profile: profile ?? SAMPLE_PROFILE,
    });
    setReport(
      `${TARGETS[target].label} sample form: ${result.filledFieldCount} filled, ${result.skippedFieldCount} unchanged, ${result.unfilledRequired.length} required left.`,
    );
  };

  return (
    <div className="flex flex-col gap-2 rounded-md border border-dashed p-2 text-xs">
      <span className="font-medium">Dev: connector check on sample forms</span>
      <ToggleGroup
        multiple={false}
        value={[target]}
        onValueChange={(values) => {
          if (isTarget(values[0])) setTarget(values[0]);
        }}
        className="w-full flex-wrap"
      >
        {Object.entries(TARGETS).map(([value, { label }]) => (
          <ToggleGroupItem key={value} value={value} className="text-[11px]">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button size="sm" variant="outline" onClick={() => void run()}>
        Fill the {TARGETS[target].label} sample
      </Button>
      {report ? (
        <Alert>
          <AlertDescription className="text-[11px]">{report}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
