import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["src/lib/podcast-navigation.test.ts", "src/lib/podcast-playback.test.ts"] } });
