/* eslint-disable i18next/no-literal-string */
"use client";

import { useEffect } from "react";

import { captureException } from "@workspace/monitoring-web";

const SHOWS_ERROR_DETAILS = process.env.NODE_ENV === "development";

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

  return (
    <html lang="en">
      <body>
        <h2>Something went wrong!</h2>
        {/* Messages and stacks can expose internals: development only.
            The digest is a reference to the server log, safe to show. */}
        {SHOWS_ERROR_DETAILS && <p>{error.message}</p>}
        {(error.digest ?? (SHOWS_ERROR_DETAILS && error.stack)) && (
          <details>
            <summary>More details</summary>
            {error.digest && <p>Reference: {error.digest}</p>}
            {SHOWS_ERROR_DETAILS && error.stack && <pre>{error.stack}</pre>}
          </details>
        )}
        <button onClick={() => retry()}>Try again</button>
      </body>
    </html>
  );
}
