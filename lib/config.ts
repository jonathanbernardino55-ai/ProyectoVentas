import "server-only";
import { Connection } from "@solana/web3.js";

function env(name: string): string {
  const v = process.env[name]?.trim();
  if (!v) throw new Error(`Falta la variable de entorno ${name}`);
  return v;
}

/** Se evalúa en cada petición para que `next build` no exija secretos. */
export function getConfig() {
  const cluster = process.env.SOLANA_CLUSTER ?? "devnet";
  if (cluster !== "devnet" && cluster !== "mainnet") throw new Error("SOLANA_CLUSTER inválido");
  const secret = env("SALE_LINK_SECRET");
  if (secret.length < 32) throw new Error("SALE_LINK_SECRET debe tener al menos 32 caracteres");
  const commitment = process.env.VERIFY_COMMITMENT ?? "finalized";
  if (commitment !== "confirmed" && commitment !== "finalized") throw new Error("VERIFY_COMMITMENT inválido");

  return {
    cluster: cluster as "devnet" | "mainnet",
    commitment: commitment as "confirmed" | "finalized",
    secret,
    appUrl: new URL(env("APP_URL")).origin, // nunca derivado del header Host
    merchants: new Set(env("MERCHANT_ALLOWLIST").split(",").map((s) => s.trim())),
    maxLamports: BigInt(process.env.MAX_LAMPORTS ?? "10000000000"),
    connection: new Connection(env("SOLANA_RPC_URL"), "confirmed"),
  };
}
export type Config = ReturnType<typeof getConfig>;
