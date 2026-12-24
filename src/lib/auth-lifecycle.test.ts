import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthLifecycle } from "./auth-lifecycle";

describe("auth lifecycle", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const actions = { clear: vi.fn(), refresh: vi.fn(), recover: vi.fn() };
    return { ...actions, ...createAuthLifecycle(actions) };
  }

  it("does not invalidate on initial session, tab focus or token refresh", () => {
    const a = setup();
    a.handle("INITIAL_SESSION", "a");
    for (let i = 0; i < 50; i++) {
      a.handle("SIGNED_IN", "a");
      a.handle("TOKEN_REFRESHED", "a");
    }
    vi.runAllTimers();
    expect(a.clear).not.toHaveBeenCalled();
    expect(a.refresh).not.toHaveBeenCalled();
  });

  it("clears account data immediately and coalesces deferred refreshes", () => {
    const a = setup();
    a.handle("INITIAL_SESSION", "a");
    a.handle("SIGNED_OUT", null);
    a.handle("SIGNED_IN", "b");
    a.handle("SIGNED_IN", "b");
    expect(a.clear).toHaveBeenCalledTimes(2);
    expect(a.refresh).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(a.refresh).toHaveBeenCalledTimes(1);
  });

  it("refreshes profile edits without clearing the account cache", () => {
    const a = setup();
    a.handle("INITIAL_SESSION", "a");
    a.handle("USER_UPDATED", "a");
    vi.runAllTimers();
    expect(a.refresh).toHaveBeenCalledTimes(1);
    expect(a.clear).not.toHaveBeenCalled();
  });

  it("preserves password recovery through a repeated SIGNED_IN event", () => {
    const a = setup();
    a.handle("INITIAL_SESSION", null);
    a.handle("PASSWORD_RECOVERY", "a");
    a.handle("SIGNED_IN", "a");
    vi.runAllTimers();
    expect(a.recover).toHaveBeenCalledTimes(1);
    expect(a.refresh).not.toHaveBeenCalled();
  });

  it("cleans up an outstanding scheduled action on disposal", () => {
    const a = setup();
    a.handle("INITIAL_SESSION", null);
    a.handle("SIGNED_IN", "a");
    a.dispose();
    vi.runAllTimers();
    expect(a.refresh).not.toHaveBeenCalled();
  });
});
