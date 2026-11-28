// TNB PDF watermark (editorial standard): small original logo in the bottom-right
// footer corner of every page, outside the usual text margins. Pure JS (pdf-lib),
// runs in the Worker. Never returns an unmarked file: any problem throws.
import { PDFDocument } from "pdf-lib";
import { TNB_LOGO_PNG_BASE64 } from "./watermark-logo.server";

import { getWatermarkPlacement, isPdfFile, WATERMARK_PRODUCER, WATERMARK_SPEC } from "../../../supabase/functions/tnb-library-admin/watermark-policy.ts";
export { WATERMARK_SPEC };

export class WatermarkError extends Error {}

export const isPdf = isPdfFile;

export async function watermarkPdf(bytes: Uint8Array): Promise<Uint8Array> {
  try { return await mark(bytes); }
  catch (e) { if (e instanceof WatermarkError) throw e; throw new WatermarkError("PDF jest uszkodzony lub w nieobsługiwanym formacie."); }
}

async function mark(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isPdfFile(bytes)) throw new WatermarkError("Plik nie jest prawidłowym dokumentem PDF.");
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(bytes);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (/encrypt/i.test(msg)) throw new WatermarkError("PDF jest zabezpieczony hasłem lub szyfrowaniem — nie można dodać znaku wodnego. Prześlij wersję bez zabezpieczeń.");
    throw new WatermarkError("PDF jest uszkodzony lub w nieobsługiwanym formacie.");
  }
  const pages = doc.getPages();
  if (!pages.length) throw new WatermarkError("PDF nie zawiera żadnych stron.");
  const logo = await doc.embedPng(Uint8Array.from(atob(TNB_LOGO_PNG_BASE64), (c) => c.charCodeAt(0)));
  for (const p of pages) {
    const placement = getWatermarkPlacement(p.getCropBox());
    // Too small or invalid for a footer mark: refuse rather than cover content.
    if (!placement) throw new WatermarkError("Strony są zbyt małe, by bezpiecznie umieścić znak wodny.");
    p.drawImage(logo, placement);
  }
  doc.setProducer(WATERMARK_PRODUCER);
  return await doc.save();
}
