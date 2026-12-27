import type { EntryIntro } from "@/lib/platform-types";
import { supabase } from "@/integrations/supabase/client";
import { getSupabaseBaseUrl } from "@/lib/supabase-url";

export type BrandSettings = Record<string, string | boolean>;

export type BrandSettingsResult = {
  settings: BrandSettings;
  canEdit: boolean;
};

type SaveBrandSettingsInput = {
  logo: string;
  favicon: string;
  og_image: string;
  header_image: string;
  header_size: string;
  site_name: string;
  slogan: string;
  show_slogan: boolean;
  public_title: string;
  public_description: string;
  site_url: string;
};

type EdgeErrorBody = {
  message?: unknown;
};

async function invokeBrand<T>(body: Record<string, unknown>): Promise<T> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError) {
    throw new Error("Nie udało się odczytać sesji. Zaloguj się ponownie.");
  }

  const accessToken = sessionData.session?.access_token;
  if (!accessToken) {
    throw new Error("Sesja wygasła. Zaloguj się ponownie.");
  }

  const { data, error } = await supabase.functions.invoke<T>("tnb-brand", {
    body,
    headers: { Authorization: "Bearer " + accessToken },
  });

  if (error) {
    const context = (error as { context?: unknown }).context;

    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as EdgeErrorBody | null;
      if (typeof payload?.message === "string" && payload.message.trim()) {
        throw new Error(payload.message);
      }
    }

    throw new Error(error.message || "Nie udało się połączyć z usługą marki.");
  }

  if (data === null) {
    throw new Error("Usługa marki zwróciła pustą odpowiedź.");
  }

  return data;
}

export function brandImageUrl(value?: string): string | null {
  if (!value) return null;
  const file = value.replace(/^brand\//, "");
  const base = getSupabaseBaseUrl();
  return base + "/functions/v1/tnb-brand?file=" + encodeURIComponent(file);
}

export async function getBrandSettings(): Promise<BrandSettingsResult> {
  return invokeBrand<BrandSettingsResult>({ action: "getBrandSettings" });
}

export async function createBrandUpload({
  data,
}: {
  data: { name: string; type: string; size: number };
}): Promise<{ path: string; token: string; bucket: string }> {
  return invokeBrand<{ path: string; token: string; bucket: string }>({
    action: "createBrandUpload",
    ...data,
  });
}

export async function finalizeBrandUpload({
  data,
}: {
  data: { path: string };
}): Promise<{ ok: true }> {
  return invokeBrand<{ ok: true }>({ action: "finalizeBrandUpload", ...data });
}

export async function saveBrandSettings({
  data,
}: {
  data: SaveBrandSettingsInput;
}): Promise<{ ok: true }> {
  return invokeBrand<{ ok: true }>({ action: "saveBrandSettings", settings: data });
}

export function introUrl(revision: string) {
  return getSupabaseBaseUrl() + "/functions/v1/tnb-brand?intro=" + encodeURIComponent(revision);
}

export async function saveIntro(intro: EntryIntro, file: File | null) {
  if (file && intro.kind === "video") {
    const {path, token} = await invokeBrand<{path:string;token:string}>({action:"introUpload"});
    const {error} = await supabase.storage.from("tnb-intro").uploadToSignedUrl(path,token,file,{contentType:"video/mp4"});
    if (error) throw new Error("Nie udało się przesłać filmu. Spróbuj ponownie.");
    intro = {...intro,clip:path};
  }
  return invokeBrand<EntryIntro>({action:"saveIntro",intro});
}

export async function previewIntro() {
  return (await invokeBrand<{url:string}>({action:"introPreview"})).url;
}
