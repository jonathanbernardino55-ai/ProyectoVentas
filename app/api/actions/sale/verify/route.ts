import type { CompletedAction } from "@solana/actions";
import bs58 from "bs58";
import { getConfig, type Config } from "@/lib/config";
import { ActionFailure, handle, json, preflight, readBody } from "@/lib/http";
import { findPayment, findSettledPayment } from "@/lib/settle";
import { formatSol, parsePublicKey, parseSale } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const OPTIONS = preflight;

async function waitForTransaction(signature: string, cfg: Config) {
  const deadline = Date.now() + 45_000;
  do {
    const tx = await cfg.connection.getTransaction(signature, {
      commitment: cfg.commitment,
      maxSupportedTransactionVersion: 0,
    });
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, 2_000));
  } while (Date.now() < deadline);
  throw new ActionFailure("Transacción aún sin confirmar. Vuelve a verificar.", 503);
}

/** Paso 4: verificar el resultado en la blockchain. */
export const POST = (req: Request) =>
  handle(async () => {
    const cfg = getConfig();
    // Un pago enviado a tiempo puede verificarse después de que expire el enlace.
    const sale = parseSale(new URL(req.url), cfg, { allowExpired: true });
    const body = await readBody(req);
    const account = parsePublicKey(body.account, "account");
    const signature = body.signature;
    let bytes = 0;
    try {
      if (typeof signature === "string" && signature.length <= 88) bytes = bs58.decode(signature).length;
    } catch {}
    if (bytes !== 64) throw new ActionFailure("Firma inválida");

    const tx = await waitForTransaction(signature as string, cfg);
    if (!tx.meta || tx.meta.err) throw new ActionFailure("La transacción falló en la blockchain", 422);

    const payer = findPayment(tx, sale);
    if (!payer || !payer.equals(account)) {
      throw new ActionFailure("La transacción no corresponde a esta venta", 422);
    }
    // Si dos personas pagaron la misma venta, solo cuenta la primera.
    const first = await findSettledPayment(cfg, sale);
    if (first && first.signature !== signature) {
      throw new ActionFailure("Esta venta ya fue pagada con otra transacción", 409);
    }

    // Aquí actualizarías tu base de datos, de forma idempotente (clave: merchant + saleId).
    const result: CompletedAction = {
      type: "completed",
      icon: `${cfg.appUrl}/icon.svg`,
      title: `Venta #${sale.saleId} registrada`,
      description: `${formatSol(sale.amount)} verificado en ${cfg.cluster} (${cfg.commitment}).`,
      label: "Completada",
    };
    return json(result);
  });
