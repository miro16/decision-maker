import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError, type User } from "@supabase/auth-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_OUTAGE_MESSAGE, authOutageResponse, gateSession } from "./session-gate";

const user = { id: "user-1" } as User;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("gateSession", () => {
  it("treats a retryable auth failure as an outage and keeps the error", () => {
    const error = new AuthRetryableFetchError("upstream unavailable", 0);

    const gate = gateSession({ data: { user: null }, error });

    expect(gate).toEqual({ kind: "outage", error });
  });

  it("treats an auth 5xx that is not the retryable class as an outage", () => {
    const error = new AuthApiError("malformed user response", 500, "unexpected");

    const gate = gateSession({ data: { user: null }, error });

    expect(gate).toEqual({ kind: "outage", error });
  });

  it("treats a missing session as anonymous", () => {
    const gate = gateSession({ data: { user: null }, error: new AuthSessionMissingError() });

    expect(gate).toEqual({ kind: "anonymous" });
  });

  it("treats a rejected token as anonymous", () => {
    const gate = gateSession({
      data: { user: null },
      error: new AuthApiError("invalid claim", 401, "bad_jwt"),
    });

    expect(gate).toEqual({ kind: "anonymous" });
  });

  it("returns the user when getUser succeeds", () => {
    const gate = gateSession({ data: { user }, error: null });

    expect(gate).toEqual({ kind: "user", user });
  });

  it("returns anonymous when there is no user and no error", () => {
    const gate = gateSession({ data: { user: null }, error: null });

    expect(gate).toEqual({ kind: "anonymous" });
  });
});

describe("authOutageResponse", () => {
  it("logs the AuthError object and answers 503", async () => {
    const error = new AuthRetryableFetchError("upstream unavailable", 503);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const response = authOutageResponse(error);

    expect(spy).toHaveBeenCalledWith("auth.getUser failed", error);
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await response.text()).toBe(AUTH_OUTAGE_MESSAGE);
    expect(AUTH_OUTAGE_MESSAGE).toBe("Authentication service is unavailable");
  });
});
