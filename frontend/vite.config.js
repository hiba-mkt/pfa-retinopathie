import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Le proxy redirige /api vers FastAPI (port 8000) : pas de problème de CORS en développement.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { "/api": "http://localhost:8000" } },
});
