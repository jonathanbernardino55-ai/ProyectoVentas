/** El cliente trata la transacción recibida como no confiable: la compara con lo esperado. */
import { Transaction } from "@solana/web3.js";
import { MEMO_PROGRAM_ID, buildSaleInstructions, type SaleArgs } from "./instruction";

export function assertSafeTransaction(tx: Transaction, sale: SaleArgs) {
  const fail = () => {
    throw new Error("La transacción no coincide con la venta. No se firmó nada.");
  };
  if (!tx.feePayer?.equals(sale.buyer)) fail();

  const expected = buildSaleInstructions(sale);
  if (tx.instructions.length < expected.length) fail();

  tx.instructions.forEach((ix, i) => {
    if (ix.keys.some((k) => k.isSigner && !k.pubkey.equals(sale.buyer))) fail();
    const want = expected[i];
    if (want) {
      // Se permiten cuentas extra al final (p. ej. referencia de Action Identity).
      const same =
        ix.programId.equals(want.programId) &&
        ix.data.equals(want.data) &&
        want.keys.every((k, j) => ix.keys[j]?.pubkey.equals(k.pubkey) && ix.keys[j].isSigner === k.isSigner);
      if (!same) fail();
    } else if (!ix.programId.equals(MEMO_PROGRAM_ID) || ix.keys.length) {
      fail(); // solo se toleran memos sin cuentas
    }
  });
}
