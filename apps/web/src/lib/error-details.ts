/**
 * What an error boundary may show the visitor. Messages and stacks can
 * carry internals (API responses, file paths, queries), so they appear in
 * development only. The digest is an opaque reference to the server log
 * entry and is always safe to show.
 */
export interface VisibleErrorDetails {
  message?: string;
  stack?: string;
  digest?: string;
}

export const visibleErrorDetails = (
  error: Error & { digest?: string },
  isDevelopment: boolean,
): VisibleErrorDetails => ({
  message: isDevelopment && error.message ? error.message : undefined,
  stack: isDevelopment && error.stack ? error.stack : undefined,
  digest: error.digest || undefined,
});
