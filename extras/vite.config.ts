/**
 * Solo si tu frontend es Vite + React (en lugar de las páginas de Next.js).
 * Instala @vitejs/plugin-react y copia este archivo a la raíz del frontend.
 * El proxy existe únicamente en `vite dev`. En producción, tu hosting o reverse proxy
 * debe enrutar /api/actions/* y /actions.json hacia la API en el MISMO dominio público.
 */
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const target = env.API_PROXY_TARGET || "http://localhost:3000";
  const proxy = { target, changeOrigin: true };
  return {
    plugins: [react()],
    server: { proxy: { "/api/actions": proxy, "/actions.json": proxy, "/icon.svg": proxy } },
  };
});
