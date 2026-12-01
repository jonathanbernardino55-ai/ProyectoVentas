/**
 * Genera el enlace de una venta. Ejecutar SOLO en backend/CLI (usa el secreto).
 * Uso: npm run sale -- <merchant> <saleId> <lamports> [minutosDeVida]
 */
import { PublicKey } from "@solana/web3.js";
import { signSale } from "../lib/sale";

const [merchant, saleId, amount, minutes = "30"] = process.argv.slice(2);
const { APP_URL, SALE_LINK_SECRET: secret, SOLANA_CLUSTER: cluster = "devnet" } = process.env;
if (!merchant || !saleId || !amount || !APP_URL || !secret) {
  console.error("Uso: npm run sale -- <merchant> <saleId> <lamports> [minutos] (con .env.local completo)");
  process.exit(1);
}

const params = {
  merchant: new PublicKey(merchant).toBase58(),
  saleId,
  amount,
  exp: String(Math.floor(Date.now() / 1000) + Number(minutes) * 60),
};
const token = signSale(params, { secret, cluster });
const query = new URLSearchParams({ ...params, token }).toString();
const actionUrl = `${new URL(APP_URL).origin}/api/actions/sale?${query}`;
const action = encodeURIComponent(`solana-action:${actionUrl}`);

console.log("Página propia :", `${new URL(APP_URL).origin}/venta?${query}`);
console.log("Action URL    :", actionUrl);
console.log("Blink (prueba):", `https://dial.to/?action=${action}&cluster=${cluster}`);
