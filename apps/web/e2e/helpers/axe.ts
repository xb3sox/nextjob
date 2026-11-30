import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

const WCAG_AA = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22a",
  "wcag22aa",
];
const BLOCKING_IMPACTS = new Set(["serious", "critical"]);

/** One line of up to `length` characters. */
const oneLine = (text: string, length: number) =>
  text.replaceAll(/\s+/gu, " ").slice(0, length);

/**
 * Runs axe against the current page (WCAG 2.2 A/AA rules) and fails on any
 * serious or critical violation, listing the rule and the first elements
 * with their markup (generated ids alone do not say which element failed).
 */
export const expectNoSeriousA11yViolations = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_AA)
    .analyze();

  const blocking = violations
    .filter(({ impact }) => impact && BLOCKING_IMPACTS.has(impact))
    .map(
      ({ id, impact, help, nodes }) =>
        `${id} (${impact}): ${help} at ${nodes
          .slice(0, 3)
          .map(
            ({ target, html, failureSummary }) =>
              `${target.join(" ")} ${oneLine(html, 200)} ${oneLine(failureSummary ?? "", 200)}`,
          )
          .join(", ")}`,
    );

  expect(blocking, "serious or critical accessibility violations").toEqual([]);
};
