import { choose, defaults } from "./cookie-preferences";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { playableSource, readProgress, saveProgress } from "./podcast-playback";
const signed = "https://example.test/storage/v1/object/sign/podcast-files/e/audio.mp3?token=mock";
beforeEach(() => {
  const values = new Map<string,string>();
  vi.stubGlobal("localStorage", {
    getItem: (key:string) => values.get(key) ?? null,
    setItem: (key:string,value:string) => values.set(key,value),
    removeItem: (key:string) => values.delete(key),
  });
});
describe("Głos TnB playback", () => {
  it("accepts signed private audio and direct HTTPS media, not paths or web pages", () => {
    expect(playableSource({allowed:true,src:signed,external:null})).toBe(signed);
    expect(playableSource({allowed:true,src:null,external:"https://cdn.example.test/audio.mp3?download=1"})).toBe("https://cdn.example.test/audio.mp3?download=1");
    for (const value of ["e/audio.mp3","javascript:alert(1)","https://example.test/player","http://example.test/audio.mp3","https://example.test/storage/v1/object/sign/podcast-files/e/audio.mp3"]) {
      expect(playableSource({allowed:true,src:value,external:null})).toBeNull();
    }
  });
  it("persists progress per episode and account, and clears completed progress", () => {
    choose(defaults);
    saveProgress("guest","a",19,100);
    expect(localStorage.getItem("tnb-podcast-progress:v1:guest:a")).toBeNull();
    choose({ ...defaults, progress:true });
    saveProgress("guest","a",31,100);
    expect(localStorage.getItem("tnb-podcast-progress:v1:guest:a")).toBe("31");
    expect(readProgress("guest","a")).toBe(31);
    expect(readProgress("member","a")).toBe(0);
    expect(readProgress("guest","b")).toBe(0);
    saveProgress("guest","a",98,100);
    expect(readProgress("guest","a")).toBe(0);
    saveProgress("guest","a",NaN,100);
    expect(readProgress("guest","a")).toBe(0);
  });
  it("keeps one public audio element outside route outlets", () => {
    const root = readFileSync(new URL("../routes/__root.tsx",import.meta.url),"utf8");
    const player = readFileSync(new URL("../components/podcast/PodcastPlayback.tsx",import.meta.url),"utf8");
    const detail = readFileSync(new URL("../routes/podcast.$slug.tsx",import.meta.url),"utf8");
    expect(root).toContain("<PersistentAudioShell");
    expect(root).toContain("<ModuleGate><Outlet");
    expect(root).toContain('key={account + ":" + scope}');
    expect(player.match(/<audio /g)).toHaveLength(1);
    expect(detail).not.toContain("<AudioPlayer");
  });
  it("confirms storage objects before reporting availability or attaching paths", () => {
    const edge = readFileSync(new URL("../../supabase/functions/tnb-podcast/index.ts",import.meta.url),"utf8");
    expect(edge).toContain("has_audio: !!episode.audio_path && present.has(episode.audio_path)");
    expect(edge).toContain("has_cover: !!episode.cover_path && present.has(episode.cover_path)");
    expect(edge).toContain("createSignedUrls");
    expect(edge).toContain("existingPaths(db, [input.path])");
  });
});
