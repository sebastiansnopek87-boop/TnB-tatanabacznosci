import { PDFDocument, PDFName, PDFRawStream } from "npm:pdf-lib@1.17.1";
import { watermarkPdf } from "./watermark-pdf.ts";

const PIXEL_PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII="),
  (character) => character.charCodeAt(0),
);

async function createSourcePdf() {
  const source = await PDFDocument.create();
  const first = source.addPage([595.28, 841.89]);
  const image = await source.embedPng(PIXEL_PNG);
  first.drawImage(image, { x: 48, y: 620, width: 24, height: 24 });
  first.drawRectangle({ x: 48, y: 560, width: 180, height: 32, borderWidth: 1 });
  source.addPage([420, 595]);
  return new Uint8Array(await source.save());
}

function countEmbeddedImages(document: PDFDocument) {
  return document.context.enumerateIndirectObjects().filter(([, object]) => {
    if (!(object instanceof PDFRawStream)) return false;
    return object.dict.get(PDFName.of("Subtype"))?.toString() === "/Image";
  }).length;
}

Deno.test("watermark preserves source bytes, page geometry and existing images", async () => {
  const original = await createSourcePdf();
  const originalSnapshot = original.slice();
  const sourceDocument = await PDFDocument.load(original);
  const sourcePages = sourceDocument.getPages().map((page) => {
    const box = page.getCropBox();
    return { width: box.width, height: box.height };
  });
  const sourceImageCount = countEmbeddedImages(sourceDocument);

  const marked = await watermarkPdf(original);
  const markedDocument = await PDFDocument.load(marked, { updateMetadata: false });
  const markedPages = markedDocument.getPages().map((page) => {
    const box = page.getCropBox();
    return { width: box.width, height: box.height };
  });

  if (original.some((byte, index) => byte !== originalSnapshot[index])) {
    throw new Error("The original PDF bytes were mutated.");
  }
  if (marked.every((byte, index) => byte === original[index]) || marked.length !== original.length) {
    // A valid derivative can have a different length; byte equality is the invariant that matters.
    if (marked.length === original.length && marked.every((byte, index) => byte === original[index])) {
      throw new Error("Watermark processor returned the original unmarked PDF.");
    }
  }
  if (markedDocument.getPageCount() !== 2) throw new Error("Page count changed.");
  if (JSON.stringify(markedPages) !== JSON.stringify(sourcePages)) throw new Error("Page dimensions changed.");
  if (countEmbeddedImages(markedDocument) < sourceImageCount + 2) throw new Error("Watermark images are missing.");
  if (markedDocument.getProducer() !== "TATA NA BACZNOŚCI — znak wodny TNB") {
    throw new Error("PDF producer marker is missing.");
  }
});

Deno.test("watermark rejects narrow pages instead of covering document content", async () => {
  const source = await PDFDocument.create();
  source.addPage([100, 200]);
  let message = "";
  try {
    await watermarkPdf(new Uint8Array(await source.save()));
  } catch (error) {
    message = error instanceof Error ? error.message : "";
  }
  if (!message.includes("Strony są zbyt małe")) throw new Error("Narrow page was not rejected.");
});

Deno.test("watermark rejects invalid PDF bytes without an unmarked fallback", async () => {
  let message = "";
  try {
    await watermarkPdf(new TextEncoder().encode("not a pdf"));
  } catch (error) {
    message = error instanceof Error ? error.message : "";
  }
  if (!message.includes("nie jest prawidłowym dokumentem PDF")) {
    throw new Error("Invalid PDF bytes were not rejected.");
  }
});

Deno.test("watermark rejects a PDF with no pages", async () => {
  const source = await PDFDocument.create();
  let message = "";
  try {
    await watermarkPdf(new Uint8Array(await source.save()));
  } catch (error) {
    message = error instanceof Error ? error.message : "";
  }
  if (!message.includes("nie zawiera żadnych stron")) throw new Error("Empty PDF was not rejected.");
});
