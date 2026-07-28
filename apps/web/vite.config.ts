import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/rest": "http://127.0.0.1:54321",
      "/storage": "http://127.0.0.1:54321",
    },
  },
});
