import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    host: process.env.HOST ?? "127.0.0.1",
    port: 5173,
    proxy: { "/api": process.env.API_TARGET ?? "http://127.0.0.1:4000" },
  },
});
