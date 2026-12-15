export type LibraryPdfPipelineDependencies = {
  markPending: () => Promise<void>;
  markProcessing: () => Promise<void>;
  readOriginal: () => Promise<Uint8Array>;
  transform: (bytes: Uint8Array) => Promise<Uint8Array>;
  uploadFinal: (bytes: Uint8Array) => Promise<string>;
  attachFinal: (path: string) => Promise<void>;
  removeFinal: (path: string) => Promise<void>;
  markFailed: (message: string) => Promise<void>;
};
export type LibraryPdfPipelineResult =
  | { status: "ready"; path: string }
  | { status: "failed"; error: string };
/** Coordinates PDF processing and removes an uploaded object if DB attachment fails. */
export async function runLibraryPdfPipeline(
  dependencies: LibraryPdfPipelineDependencies,
): Promise<LibraryPdfPipelineResult> {
  let uploadedPath: string | null = null;
  try {
    await dependencies.markPending();
    await dependencies.markProcessing();
    const original = await dependencies.readOriginal();
    const finalized = await dependencies.transform(original);
    uploadedPath = await dependencies.uploadFinal(finalized);
    await dependencies.attachFinal(uploadedPath);
    return { status: "ready", path: uploadedPath };
  } catch (error) {
    const failures = [error instanceof Error ? error.message : "Nieoczekiwany błąd przetwarzania PDF."];
    if (uploadedPath) {
      try { await dependencies.removeFinal(uploadedPath); }
      catch (cleanupError) { failures.push(cleanupError instanceof Error ? cleanupError.message : "Nie udało się usunąć osieroconego pliku."); }
    }
    try { await dependencies.markFailed(failures[0]); }
    catch (statusError) { failures.push(statusError instanceof Error ? statusError.message : "Nie udało się zapisać statusu błędu."); }
    return { status: "failed", error: failures.join(" ") };
  }
}
