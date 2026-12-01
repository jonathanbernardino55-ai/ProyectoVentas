import "server-only";
import { createActionHeaders } from "@solana/actions";

export class ActionFailure extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export function headers() {
  return createActionHeaders({
    chainId: process.env.SOLANA_CLUSTER === "mainnet" ? "mainnet" : "devnet",
    actionVersion: "2.4",
  });
}

export const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { ...headers(), "Cache-Control": "no-store" } });

export const preflight = () => new Response(null, { status: 204, headers: headers() });

/** Todos los errores salen con CORS y con el formato ActionError ({ message }). */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ActionFailure) return json({ message: e.message }, e.status);
    console.error(e);
    return json({ message: "Error interno. Intenta de nuevo." }, 500);
  }
}

export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 2048) throw new ActionFailure("Cuerpo demasiado grande", 413);
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object") return body;
  } catch {}
  throw new ActionFailure("JSON inválido");
}
