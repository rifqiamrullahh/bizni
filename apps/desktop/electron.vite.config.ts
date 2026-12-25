import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";

const projectDirectory = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  main: {
    define: { __BIZNI_ISSUER__: JSON.stringify(process.env.BIZNI_ISSUER_PUBLIC?.trim() || "") },
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: resolve(projectDirectory, "src/main/index.ts"),
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: resolve(projectDirectory, "src/preload/index.ts"),
        output: {
          format: "cjs",
          entryFileNames: "index.cjs",
        },
      },
    },
  },
  renderer: {
    define: { __BIZNI_BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 12) ?? "lokal") },
    root: resolve(projectDirectory, "src/renderer"),
    build: {
      rollupOptions: {
        input: resolve(projectDirectory, "src/renderer/index.html"),
      },
    },
  },
});