import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import tsconfigPaths from "vite-tsconfig-paths";

/**
 * Generuje unikalny identyfikator buildu i udostępnia go w dwóch miejscach:
 * - jako stała __TNB_VERSION__ w kodzie (define)
 * - jako publiczny plik /tnb-version.json (asset w build, middleware w dev)
 * Klient porównuje te dwie wartości, żeby wykryć nową wersję bez odświeżania.
 */
function tnbVersionPlugin(): Plugin {
  const version = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    name: "tnb-version",
    config() {
      return { define: { __TNB_VERSION__: JSON.stringify(version) } };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === "/tnb-version.json") {
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ version }));
          return;
        }
        next();
      });
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "tnb-version.json",
        source: JSON.stringify({ version }),
      });
    },
  };
}

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      routesDirectory: "./src/routes",
      generatedRouteTree: "./src/routeTree.gen.ts",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    tnbVersionPlugin(),
  ],
});
