import path from "path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import tailwindcss from "@tailwindcss/vite";

const configDirectory = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig(({ command, mode }) => {
  const repositoryRoot = path.resolve(configDirectory, "..");
  const backendUrl = loadEnv(mode, repositoryRoot, "BACKEND_URL")
    .BACKEND_URL?.trim();

  if (command === "serve" && !backendUrl) {
    throw new Error("BACKEND_URL is required for the Vite development proxy.");
  }

  return {
    publicDir: "src/public",
    devtools: {
      apply: "serve",
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        "@": path.resolve(configDirectory, "./src"),
      },
    },
    server: {
      ...(backendUrl
        ? {
            proxy: {
              "/api": {
                target: backendUrl,
                changeOrigin: true,
              },
            },
          }
        : {}),
    },
  };
});
