import "server-only";
import { PublicKey, SystemProgram, type VersionedTransactionResponse } from "@solana/web3.js";
import type { Config } from "./config";
import { saleReference } from "./instruction";

interface SaleKey {
  merchant: PublicKey;
  saleId: bigint;
  amount: bigint;
}

/**
 * Si la transacción es un pago válido de ESTA venta, devuelve al comprador; si no, null.
 * Exige: éxito en cadena, transferencia del System Program por el monto exacto al comercio,
 * firmada por el pagador, e incluyendo la referencia de la venta.
 */
export function findPayment(tx: VersionedTransactionResponse, sale: SaleKey): PublicKey | null {
  if (!tx.meta || tx.meta.err) return null;
  const message = tx.transaction.message;
  const keys = message.getAccountKeys({ accountKeysFromLookups: tx.meta.loadedAddresses });
  const reference = saleReference(sale.merchant, sale.saleId);

  for (const ix of message.compiledInstructions) {
    if (!keys.get(ix.programIdIndex)?.equals(SystemProgram.programId)) continue;
    const data = Buffer.from(ix.data);
    // SystemInstruction::Transfer = índice 2 (u32 LE) + lamports (u64 LE)
    if (data.length !== 12 || data.readUInt32LE(0) !== 2 || data.readBigUInt64LE(4) !== sale.amount) continue;
    const [from, to, ...rest] = ix.accountKeyIndexes;
    if (from === undefined || to === undefined || !message.isAccountSigner(from)) continue;
    if (!keys.get(to)?.equals(sale.merchant)) continue;
    if (!rest.some((i) => keys.get(i)?.equals(reference))) continue;
    return keys.get(from) ?? null;
  }
  return null;
}

/** Busca el pago confirmado más antiguo de esta venta (el primero gana). */
export async function findSettledPayment(cfg: Config, sale: SaleKey) {
  const reference = saleReference(sale.merchant, sale.saleId);
  const sigs = await cfg.connection.getSignaturesForAddress(reference, { limit: 10 }, "confirmed");
  for (const s of [...sigs].reverse()) {
    if (s.err) continue;
    const tx = await cfg.connection.getTransaction(s.signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    const buyer = tx && findPayment(tx, sale);
    if (buyer) return { signature: s.signature, buyer };
  }
  return null;
}
