import "server-only";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import type { Config } from "./config";
import { ActionFailure } from "./http";
import { MIN_NEW_ACCOUNT_LAMPORTS } from "./instruction";
import { isValidToken } from "./sale";

const U64_MAX = (1n << 64n) - 1n;

export function parsePublicKey(value: unknown, field: string): PublicKey {
  if (typeof value !== "string" || value.length < 32 || value.length > 44) {
    throw new ActionFailure(`${field}: dirección inválida`);
  }
  try {
    const key = new PublicKey(value);
    if (key.toBase58() !== value) throw new Error("no canónica");
    return key;
  } catch {
    throw new ActionFailure(`${field}: dirección inválida`);
  }
}

function parseU64(value: string, field: string): bigint {
  if (!/^(0|[1-9]\d{0,19})$/.test(value) || BigInt(value) > U64_MAX) {
    throw new ActionFailure(`${field} inválido`);
  }
  return BigInt(value);
}

/** Validaciones sin red: formato, integridad del enlace, lista de comercios y límites. */
export function parseSale(url: URL, cfg: Config, { allowExpired = false } = {}) {
  const get = (name: string) => {
    const all = url.searchParams.getAll(name);
    if (all.length !== 1) throw new ActionFailure(`Parámetro requerido y único: ${name}`);
    return all[0];
  };
  const params = { merchant: get("merchant"), saleId: get("saleId"), amount: get("amount"), exp: get("exp") };
  const token = get("token");

  if (!isValidToken(params, token, cfg)) throw new ActionFailure("Enlace de venta no auténtico", 403);

  const merchant = parsePublicKey(params.merchant, "merchant");
  if (!cfg.merchants.has(merchant.toBase58())) throw new ActionFailure("Comercio no autorizado", 403);
  // Para comercios con multisig (PDA) quita esta regla y apóyate solo en la lista.
  if (!PublicKey.isOnCurve(merchant.toBytes())) throw new ActionFailure("El comercio debe ser una wallet", 403);

  const saleId = parseU64(params.saleId, "saleId");
  const amount = parseU64(params.amount, "amount");
  if (amount === 0n || amount > cfg.maxLamports) throw new ActionFailure("Monto fuera de rango");

  const exp = parseU64(params.exp, "exp");
  if (!allowExpired && exp < BigInt(Math.floor(Date.now() / 1000))) {
    throw new ActionFailure("El enlace de venta expiró", 410);
  }

  return { merchant, saleId, amount, query: new URLSearchParams({ ...params, token }).toString() };
}

/**
 * Validación on-chain: si la cuenta existe debe ser una wallet (System Program, no ejecutable).
 * Si aún no existe (wallet sin fondos), el pago debe alcanzar para crearla.
 */
export async function assertMerchantOnChain(merchant: PublicKey, amount: bigint, cfg: Config) {
  const info = await cfg.connection.getAccountInfo(merchant);
  if (!info) {
    if (amount < MIN_NEW_ACCOUNT_LAMPORTS) {
      throw new ActionFailure("El monto no alcanza para activar la cuenta del comercio (mínimo 0.00089088 SOL)");
    }
    return;
  }
  if (info.executable || !info.owner.equals(SystemProgram.programId)) {
    throw new ActionFailure("La cuenta del comercio no es válida en esta red", 403);
  }
}

export const formatSol = (lamports: bigint) => {
  const frac = (lamports % 1_000_000_000n).toString().padStart(9, "0").replace(/0+$/, "");
  return `${lamports / 1_000_000_000n}${frac ? "." + frac : ""} SOL`;
};
