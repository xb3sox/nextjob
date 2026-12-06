import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InsightsDisclosure } from "../insights-disclosure";

describe("InsightsDisclosure", () => {
  it("keeps analytics collapsed until the user asks for them", () => {
    const html = renderToStaticMarkup(
      <InsightsDisclosure showLabel="Show insights" hideLabel="Hide insights">
        <p>pipeline-chart</p>
      </InsightsDisclosure>,
    );

    expect(html).toContain("Show insights");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("pipeline-chart");
  });
});
