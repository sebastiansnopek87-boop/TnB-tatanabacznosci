import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, getSession, getUser, from, select, eq, maybeSingle } = vi.hoisted(() => ({
  invoke: vi.fn(),
  getSession: vi.fn(),
  getUser: vi.fn(),
  from: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession, getUser },
    functions: { invoke },
    from,
  },
}));
vi.mock("@/lib/public-assets", () => ({
  publicAvatarUrl: vi.fn((scope: string, userId: string, version: string | undefined) =>
    `/api/public/avatar/${scope}/${userId}/${version ?? ""}`),
}));

import { getMyAvatar, removeMyAvatar, saveMyAvatar } from "./api/avatar";

const userId = "00000000-0000-4000-8000-000000000001";
const accessToken = "test-access-token";

beforeEach(() => {
  vi.clearAllMocks();
  getSession.mockResolvedValue({ data: { session: { access_token: accessToken } }, error: null });
  getUser.mockResolvedValue({ data: { user: { id: userId } }, error: null });
  invoke.mockResolvedValue({ data: { ok: true }, error: null });
  maybeSingle.mockResolvedValue({
    data: { object_path: `avatars/${userId}/avatar-v2.webp` },
    error: null,
  });
  eq.mockReturnValue({ maybeSingle });
  select.mockReturnValue({ eq });
  from.mockReturnValue({ select });
});

describe("avatar SPA API contract", () => {
  it("uploads a non-empty WebP through the authenticated Edge Function", async () => {
    const form = new FormData();
    form.set("image", new Blob(["webp-image"], { type: "image/webp" }));

    await expect(saveMyAvatar({ data: form })).resolves.toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith(
      "tnb-avatar?action=save",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "image/webp" },
        body: expect.any(Blob),
      }),
    );
  });

  it("rejects invalid input and missing sessions before invoking the function", async () => {
    await expect(saveMyAvatar({ data: new FormData() })).rejects.toThrow("Nieprawidłowy obraz avatara");
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(removeMyAvatar()).rejects.toThrow("Sesja wygasła");
    expect(invoke).not.toHaveBeenCalled();
  });

  it("removes the current user's avatar through the authenticated Edge Function", async () => {
    await expect(removeMyAvatar()).resolves.toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith(
      "tnb-avatar?action=remove",
      expect.objectContaining({
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      }),
    );
  });

  it("returns only an avatar path scoped to the authenticated user", async () => {
    await expect(getMyAvatar()).resolves.toBe(`/api/public/avatar/own/${userId}/avatar-v2.webp`);
    expect(from).toHaveBeenCalledWith("user_avatars");
    expect(select).toHaveBeenCalledWith("object_path");
    expect(eq).toHaveBeenCalledWith("user_id", userId);
  });

  it("does not expose a path belonging to another user", async () => {
    maybeSingle.mockResolvedValueOnce({
      data: { object_path: "avatars/someone-else/avatar.webp" },
      error: null,
    });
    await expect(getMyAvatar()).resolves.toBeNull();
  });

  it("preserves server error messages and rejects unsuccessful responses", async () => {
    invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Edge request failed",
        context: new Response(JSON.stringify({ message: "Zaloguj się ponownie." }), { status: 401 }),
      },
    });
    await expect(removeMyAvatar()).rejects.toThrow("Zaloguj się ponownie.");

    invoke.mockResolvedValueOnce({ data: { ok: false, message: "Upload rejected" }, error: null });
    await expect(removeMyAvatar()).rejects.toThrow("Upload rejected");
  });
});
