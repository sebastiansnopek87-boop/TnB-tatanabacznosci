import { supabase } from "@/integrations/supabase/client";
import type { ArticleMeta, MaterialSection, SourceUse } from "@/lib/editor-materials";

type Input = { data: Record<string, unknown> };
type ApiError = { message?: unknown };

export type ActionFailure = { ok: false; error: string };
export type ActionOk = { ok: true };
export type Usage = { input: number; output: number };

export type MaterialPreview = {
  ok: true; format: string; topic: string;
  sources: SourceUse[];
  duplicates: Array<{ id: string; kind: string; title: string; score: number }>;
  chars: number; tokens: number; summaries?: number;
};
export type MaterialStart = { ok: true; id: string; usage: Usage };
export type MaterialWrite = { ok: true; usage: Usage; images: string[] };
export type MaterialEditFragment = { ok: true; usage: Usage };
export type MaterialEditWhole = { ok: true; usage: Usage; report: string; changed: boolean };
export type MaterialHandoff = { ok: true; images?: number; kind?: string };

export type MaterialListItem = {
  id: string; title: string; format: string; sourceCount: number;
  imagesPending?: number; notes?: string; created_at: string; updated_at: string;
  status: string; handoff_id?: string | null;
};

export type MaterialVersion = {
  id: string; n: number; created_at: string; author: string; note: string;
  snapshot?: { title: string; subtitle: string; sections?: MaterialSection[] };
};

export type MaterialDetail = {
  material: {
    id: string; title: string; subtitle: string; sections?: MaterialSection[];
    meta?: ArticleMeta; format: string; status: string;
    duplicates?: Array<{ id: string; kind: string; title: string; score: number }>;
    sources?: SourceUse[];
    handoff_id?: string | null; handoff_at?: string | null; handoff_kind?: string | null;
  };
  versions: MaterialVersion[];
  authors?: string[];
};

async function invokeEditorMaterials<T>(action: string, data?: Record<string, unknown>): Promise<T> {
  const body = data === undefined ? { action } : { action, data };
  const { data: result, error } = await supabase.functions.invoke<T>("tnb-editor-materials", { body });
  if (error) {
    const context = (error as { context?: unknown }).context;
    if (typeof Response !== "undefined" && context instanceof Response) {
      const payload = (await context.clone().json().catch(() => null)) as ApiError | null;
      if (typeof payload?.message === "string" && payload.message.trim()) throw new Error(payload.message);
    }
    throw new Error(error.message || "Nie udało się połączyć z usługą materiałów AI.");
  }
  return result as T;
}

export const previewCreateMaterial = ({ data }: Input) => invokeEditorMaterials<MaterialPreview>("previewCreateMaterial", data);
export const startMaterial = ({ data }: Input) => invokeEditorMaterials<MaterialStart>("startMaterial", data);
export const writeMaterial = ({ data }: Input) => invokeEditorMaterials<MaterialWrite>("writeMaterial", data);
export const generateMaterialImage = ({ data }: Input) => invokeEditorMaterials<ActionOk>("generateMaterialImage", data);
export const updateMaterialImage = ({ data }: Input) => invokeEditorMaterials<ActionOk>("updateMaterialImage", data);
export const materialImageUrls = ({ data }: Input) => invokeEditorMaterials<Record<string, string>>("materialImageUrls", data);
export const finishMaterial = ({ data }: Input) => invokeEditorMaterials<ActionOk>("finishMaterial", data);
export const listMaterials = () => invokeEditorMaterials<MaterialListItem[]>("listMaterials");
export const getMaterial = ({ data }: Input) => invokeEditorMaterials<MaterialDetail>("getMaterial", data);
export const saveMaterial = ({ data }: Input) => invokeEditorMaterials<ActionOk>("saveMaterial", data);
export const setMaterialStatus = ({ data }: Input) => invokeEditorMaterials<ActionOk>("setMaterialStatus", data);
export const restoreMaterialVersion = ({ data }: Input) => invokeEditorMaterials<ActionOk>("restoreMaterialVersion", data);
export const aiEditFragment = ({ data }: Input) => invokeEditorMaterials<MaterialEditFragment>("aiEditFragment", data);
export const aiEditWhole = ({ data }: Input) => invokeEditorMaterials<MaterialEditWhole>("aiEditWhole", data);
export const approveAndHandoff = ({ data }: Input) => invokeEditorMaterials<MaterialHandoff>("approveAndHandoff", data);
