/**
 * Modo SIN CONTRATO: no hay que desplegar nada ni tener Program ID.
 * La venta se registra con programas que ya existen en Solana:
 *   1. System Program: transferencia comprador -> comercio (+ clave "referencia" de solo lectura)
 *   2. Memo Program:   "venta:<saleId>" (queda escrito en la transacción)
 * La referencia es única por (comercio, saleId): sirve para buscar el pago después.
 *
 * Si algún día tienes un contrato propio, solo cambia buildSaleInstructions().
 */
import { Buffer } from "buffer";
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
/** Mínimo para crear una cuenta nueva (exención de renta, 0 bytes). */
export const MIN_NEW_ACCOUNT_LAMPORTS = 890_880n;

export interface SaleArgs {
  merchant: PublicKey;
  buyer: PublicKey;
  saleId: bigint;
  amount: bigint; // lamports
}

function u64le(value: bigint): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(value);
  return b;
}

/** Dirección determinista por venta (se usa solo como etiqueta de búsqueda). */
export function saleReference(merchant: PublicKey, saleId: bigint): PublicKey {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("sale"), merchant.toBuffer(), u64le(saleId)],
    MEMO_PROGRAM_ID,
  )[0];
}

export function buildSaleInstructions(a: SaleArgs): TransactionInstruction[] {
  const transfer = SystemProgram.transfer({ fromPubkey: a.buyer, toPubkey: a.merchant, lamports: a.amount });
  transfer.keys.push({ pubkey: saleReference(a.merchant, a.saleId), isSigner: false, isWritable: false });
  const memo = new TransactionInstruction({
    programId: MEMO_PROGRAM_ID,
    keys: [],
    data: Buffer.from(`venta:${a.saleId}`),
  });
  return [transfer, memo];
}
