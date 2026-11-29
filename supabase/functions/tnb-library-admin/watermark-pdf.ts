import { PDFDocument } from "npm:pdf-lib@1.17.1";
import { TNB_LOGO_PNG_BASE64 } from "./watermark-logo.ts";
import { getWatermarkPlacement, isPdfFile, WATERMARK_PRODUCER } from "./watermark-policy.ts";

export class WatermarkPdfError extends Error {}

export async function watermarkPdf(bytes: Uint8Array): Promise<Uint8Array> {
  if (!isPdfFile(bytes)) throw new WatermarkPdfError("Plik nie jest prawidłowym dokumentem PDF.");

  let document: PDFDocument;
  try {
    document = await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/encrypt/i.test(message)) {
      throw new WatermarkPdfError("PDF jest zabezpieczony hasłem lub szyfrowaniem — prześlij wersję bez zabezpieczeń.");
    }
    throw new WatermarkPdfError("PDF jest uszkodzony lub w nieobsługiwanym formacie.");
  }

  const pages = document.getPages();
  if (!pages.length) throw new WatermarkPdfError("PDF nie zawiera żadnych stron.");

  const logo = await document.embedPng(
    Uint8Array.from(atob(TNB_LOGO_PNG_BASE64), (character) => character.charCodeAt(0)),
  );
  for (const page of pages) {
    const placement = getWatermarkPlacement(page.getCropBox());
    if (!placement) {
      throw new WatermarkPdfError("Strony są zbyt małe, by bezpiecznie umieścić znak wodny.");
    }
    page.drawImage(logo, placement);
  }

  document.setProducer(WATERMARK_PRODUCER);
  return await document.save();
}
