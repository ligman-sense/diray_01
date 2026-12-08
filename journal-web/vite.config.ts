import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
export default defineConfig(({ mode }) => ({
  worker: { format: "es" },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("/node_modules/dexie")) return "storage";
          if (
            id.includes("/node_modules/framer-motion") ||
            id.includes("/node_modules/motion-")
          )
            return "motion";
        },
      },
    },
  },
  plugins: [
    react(),
    tailwind(),
    ...(mode === "android"
      ? []
      : [
          VitePWA({
            strategies: "injectManifest",
            srcDir: "src",
            filename: "sw.ts",
            registerType: "autoUpdate",
            injectManifest: {
              globPatterns: ["**/*.{html,css,js,woff2,svg,png}"],
              maximumFileSizeToCacheInBytes: 5_000_000,
            },
            manifest: {
              name: "VB Diary",
              short_name: "VB Diary",
              description: "A private place to write and remember.",
              start_url: "/",
              scope: "/",
              display: "standalone",
              background_color: "#f6f3ec",
              theme_color: "#24483f",
              icons: [
                { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
                { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
                {
                  src: "/icon-maskable.png",
                  sizes: "512x512",
                  type: "image/png",
                  purpose: "maskable",
                },
              ],
              share_target: {
                action: "/share-target",
                method: "POST",
                enctype: "multipart/form-data",
                params: {
                  title: "title",
                  text: "text",
                  url: "url",
                  files: [{ name: "files", accept: ["*/*"] }],
                },
              },
            },
          }),
        ]),
  ],
}));
