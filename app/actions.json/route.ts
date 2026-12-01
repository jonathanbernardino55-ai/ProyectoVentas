import { ACTIONS_CORS_HEADERS, type ActionsJson } from "@solana/actions";

const payload: ActionsJson = {
  rules: [
    // Página compartible -> API. Los query params se conservan.
    { pathPattern: "/venta", apiPath: "/api/actions/sale" },
    // Regla idempotente para quien comparta la URL de la API directamente.
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export const GET = () => Response.json(payload, { headers: ACTIONS_CORS_HEADERS });
export const OPTIONS = GET;
