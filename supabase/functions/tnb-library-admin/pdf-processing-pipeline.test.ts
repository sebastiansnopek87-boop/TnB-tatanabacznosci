import { runLibraryPdfPipeline, type LibraryPdfPipelineDependencies } from "./pdf-processing-pipeline.ts";
function createDependencies(overrides: Partial<LibraryPdfPipelineDependencies> = {}) {
  const calls: string[] = [];
  const dependencies: LibraryPdfPipelineDependencies = {
    markPending: async () => { calls.push("pending"); },
    markProcessing: async () => { calls.push("processing"); },
    readOriginal: async () => { calls.push("download"); return new Uint8Array([1, 2, 3]); },
    transform: async (bytes) => { calls.push("transform"); return bytes; },
    uploadFinal: async () => { calls.push("upload"); return "files/item/generated-tnb.pdf"; },
    attachFinal: async () => { calls.push("attach"); },
    removeFinal: async (path) => { calls.push("remove:" + path); },
    markFailed: async (message) => { calls.push("failed:" + message); },
    ...overrides,
  };
  return { calls, dependencies };
}
Deno.test("PDF pipeline completes and attaches the generated file", async () => {
  const { calls, dependencies } = createDependencies();
  const result = await runLibraryPdfPipeline(dependencies);
  if (result.status !== "ready" || result.path !== "files/item/generated-tnb.pdf") throw new Error("Pipeline did not return the attached final file.");
  if (calls.join(",") !== "pending,processing,download,transform,upload,attach") throw new Error("Unexpected successful sequence: " + calls.join(","));
});
Deno.test("PDF pipeline removes an uploaded orphan when database attachment fails", async () => {
  const { calls, dependencies } = createDependencies({ attachFinal: async () => { calls.push("attach"); throw new Error("database attach failed"); } });
  const result = await runLibraryPdfPipeline(dependencies);
  if (result.status !== "failed" || !result.error.includes("database attach failed")) throw new Error("Attachment failure was not reported.");
  if (!calls.includes("remove:files/item/generated-tnb.pdf")) throw new Error("Orphaned generated file was not removed.");
  if (!calls.some((call) => call.startsWith("failed:database attach failed"))) throw new Error("Failure state was not persisted.");
});
Deno.test("PDF pipeline stops when the initial status write fails", async () => {
  const { calls, dependencies } = createDependencies({ markPending: async () => { calls.push("pending"); throw new Error("pending write failed"); } });
  const result = await runLibraryPdfPipeline(dependencies);
  if (result.status !== "failed" || !result.error.includes("pending write failed")) throw new Error("Initial status failure was ignored.");
  if (calls.includes("download") || calls.includes("upload")) throw new Error("Processing continued after initial status failure.");
  if (!calls.some((call) => call.startsWith("failed:pending write failed"))) throw new Error("Failure status was not attempted.");
});
Deno.test("PDF pipeline preserves cleanup and failure-status errors alongside the cause", async () => {
  const { dependencies } = createDependencies({
    attachFinal: async () => { throw new Error("attach failed"); },
    removeFinal: async () => { throw new Error("cleanup failed"); },
    markFailed: async () => { throw new Error("status failed"); },
  });
  const result = await runLibraryPdfPipeline(dependencies);
  if (result.status !== "failed" || !result.error.includes("attach failed") || !result.error.includes("cleanup failed") || !result.error.includes("status failed")) throw new Error("Pipeline did not preserve all relevant failure details.");
});
