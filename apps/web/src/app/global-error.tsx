/* eslint-disable i18next/no-literal-string */
"use client";

import { useEffect } from "react";

import { captureException } from "@workspace/monitoring-web";

import { visibleErrorDetails } from "~/lib/error-details";

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  const details = visibleErrorDetails(
    error,
    process.env.NODE_ENV === "development",
  );

  return (
    <html lang="en">
      <body>
        <h2>Something went wrong!</h2>
        {details.message && <p>{details.message}</p>}
        {(details.digest ?? details.stack) && (
          <details>
            <summary>More details</summary>
            {details.digest && <p>Reference: {details.digest}</p>}
            {details.stack && <pre>{details.stack}</pre>}
          </details>
        )}
        <button onClick={() => retry()}>Try again</button>
      </body>
    </html>
  );
}
