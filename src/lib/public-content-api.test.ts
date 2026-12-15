import { beforeEach, describe, expect, it, vi } from "vitest";

const { invoke, getSession } = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession }, functions: { invoke } } }));

import { getMeeting, listMeetings } from "./api/meetings";
import { getPublicPage } from "./api/pages";
import { getEpisode, listEpisodes } from "./api/podcast";

beforeEach(() => {
  invoke.mockReset();
  getSession.mockReset().mockResolvedValue({ data: { session: null }, error: null });
});

describe("public content adapters", () => {
  it("normalizes the sections of a public CMS page", async () => {
    invoke.mockResolvedValueOnce({ data: { id: "p1", slug: "o-tnb", title: "O TNB", sections: [{ kind: "text", body: null, buttons: null }, "x"] }, error: null });
    const page = await getPublicPage({ data: { key: "o-tnb" } });
    expect(page?.sections).toHaveLength(1);
    expect(page?.sections[0]).toMatchObject({ kind: "text", body: "", buttons: [], items: [] });
  });

  it("returns null for an unpublished page and fails on a malformed response", async () => {
    invoke.mockResolvedValueOnce({ data: null, error: null });
    await expect(getPublicPage({ data: { slug: "brak" } })).resolves.toBeNull();
    invoke.mockResolvedValueOnce({ data: { error: "internal_error" }, error: null });
    await expect(getPublicPage({ data: { slug: "brak" } })).rejects.toThrow("nieprawidłową odpowiedź");
  });

  it("answers an impossible episode or meeting address without calling the backend", async () => {
    await expect(getEpisode({ data: { slug: "Zażółć gęślą" } })).resolves.toBeNull();
    await expect(getMeeting({ data: { slug: "../admin" } })).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it("still requests a valid slug", async () => {
    invoke.mockResolvedValue({ data: null, error: null });
    await expect(getEpisode({ data: { slug: "odcinek-1" } })).resolves.toBeNull();
    await expect(getMeeting({ data: { slug: "spotkanie-1" } })).resolves.toBeNull();
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("fails clearly when a list is not a list", async () => {
    invoke.mockResolvedValue({ data: { error: "internal_error" }, error: null });
    await expect(listEpisodes()).rejects.toThrow("Usługa podcastu zwróciła nieprawidłową odpowiedź.");
    await expect(listMeetings()).rejects.toThrow("Usługa spotkań zwróciła nieprawidłową odpowiedź.");
    invoke.mockResolvedValue({ data: [], error: null });
    await expect(listEpisodes()).resolves.toEqual([]);
    await expect(listMeetings()).resolves.toEqual([]);
  });
});
