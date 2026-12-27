import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // The security rules in public/_headers only allow fonts from our own files.
  build: { assetsInlineLimit: 0 },
});
