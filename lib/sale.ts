/** Descripción de la venta firmada con HMAC: nadie puede alterar comercio o monto en el enlace. */
import { createHmac, timingSafeEqual } from "node:crypto";

export interface SaleParams {
  merchant: string;
  saleId: string;
  amount: string; // lamports
  exp: string; // unix (segundos)
}

export interface SaleContext {
  secret: string;
  cluster: string;
}

export function signSale(p: SaleParams, ctx: SaleContext): string {
  // Se incluye la red para que un enlace de devnet no sirva en mainnet.
  const payload = JSON.stringify([
    "v2", ctx.cluster, p.merchant, p.saleId, p.amount, p.exp,
  ]);
  return createHmac("sha256", ctx.secret).update(payload).digest("base64url");
}

export function isValidToken(p: SaleParams, token: string, ctx: SaleContext): boolean {
  const expected = Buffer.from(signSale(p, ctx));
  const received = Buffer.from(token);
  return expected.length === received.length && timingSafeEqual(expected, received);
}
