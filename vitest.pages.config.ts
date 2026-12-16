import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["src/lib/home-content.test.ts", "src/lib/home-cta.test.ts", "src/lib/legal-pages.test.ts", "src/lib/cms-rendering.test.tsx", "src/lib/public-content-api.test.ts", "src/lib/content-detail-routes.test.tsx", "src/lib/public-forms.test.tsx"] },
});
