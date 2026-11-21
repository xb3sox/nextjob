const ALLOWED_PREFIX = "/api/nextjob/";

/**
 * Which paths a content script may have the background worker fetch with
 * the user's session. Only NextJob's own endpoints: the relay must not be a
 * way to reach account, admin or billing routes from a page-adjacent
 * context. The path is resolved by URL first, so `..` and `%2e%2e`
 * segments cannot climb out of the prefix, and absolute or
 * protocol-relative URLs resolve to another origin and are refused.
 */
export const isRelayablePath = (path: string): boolean => {
  if (!path.startsWith("/") || path.startsWith("//")) return false;

  const origin = "http://relay.invalid";
  let resolved: URL;
  try {
    resolved = new URL(path, origin);
  } catch {
    return false;
  }

  return (
    resolved.origin === origin &&
    resolved.pathname.startsWith(ALLOWED_PREFIX) &&
    resolved.pathname.length > ALLOWED_PREFIX.length
  );
};
