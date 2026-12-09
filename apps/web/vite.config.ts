import { defineConfig } from "vite";
export default defineConfig({
  server: {
    host: process.env.HOST ?? "127.0.0.1",
    port: 5173,
    proxy: { "/api": process.env.API_TARGET ?? "http://127.0.0.1:4000" },
  },
});
