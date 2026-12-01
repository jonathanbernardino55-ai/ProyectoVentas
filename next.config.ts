import type { NextConfig } from "next";

// El CORS de Actions vive en cada route handler (incluido OPTIONS).
// No pongas Access-Control-Allow-Origin: * de forma global.
const config: NextConfig = {
  // Evita el aviso sobre package-lock.json de la carpeta de usuario.
  turbopack: { root: process.cwd() },
};
export default config;
