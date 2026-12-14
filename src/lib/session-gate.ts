import { isAuthRetryableFetchError, type AuthError } from "@supabase/auth-js";

/** Stable sentence for an auth outage. The driver error stays in the log, not in this body. */
export const AUTH_OUTAGE_MESSAGE = "Authentication service is unavailable";

export interface GetUserResult<TUser> {
  data: { user: TUser | null };
  error: AuthError | null;
}

export type SessionGate<TUser> =
  { kind: "user"; user: TUser } | { kind: "anonymous" } | { kind: "outage"; error: AuthError };

/**
 * A missing session and a rejected token stay anonymous.
 * A retryable fetch failure (network, HTTP 5xx, status 0) or any other auth status ≥ 500 is an outage.
 */
export function gateSession<TUser>(result: GetUserResult<TUser>): SessionGate<TUser> {
  if (result.error && isAuthOutage(result.error)) {
    return { kind: "outage", error: result.error };
  }
  if (!result.error && result.data.user) {
    return { kind: "user", user: result.data.user };
  }
  return { kind: "anonymous" };
}

function isAuthOutage(error: AuthError): boolean {
  if (isAuthRetryableFetchError(error)) return true;
  return typeof error.status === "number" && error.status >= 500;
}

/** Logs the AuthError object (name, status, stack) and returns the API failure. */
export function authOutageResponse(error: AuthError): Response {
  // Workers collects this Error. Stringifying it would drop the stack and the status.
  // eslint-disable-next-line no-console
  console.error("auth.getUser failed", error);
  return new Response(AUTH_OUTAGE_MESSAGE, {
    status: 503,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
