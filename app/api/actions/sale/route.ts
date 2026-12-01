import { createPostResponse, type ActionGetResponse } from "@solana/actions";
import { Transaction } from "@solana/web3.js";
import { getConfig } from "@/lib/config";
import { ActionFailure, handle, json, preflight, readBody } from "@/lib/http";
import { buildSaleInstructions } from "@/lib/instruction";
import { findSettledPayment } from "@/lib/settle";
import { assertMerchantOnChain, formatSol, parsePublicKey, parseSale } from "@/lib/validate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const OPTIONS = preflight;

/** Paso 1: describir la venta. */
export const GET = (req: Request) =>
  handle(async () => {
    const cfg = getConfig();
    const sale = parseSale(new URL(req.url), cfg);
    await assertMerchantOnChain(sale.merchant, sale.amount, cfg);
    const settled = await findSettledPayment(cfg, sale);
    const m = sale.merchant.toBase58();

    const body: ActionGetResponse = {
      type: "action",
      icon: `${cfg.appUrl}/icon.svg`,
      title: `Venta #${sale.saleId}`,
      description: `Registrar venta por ${formatSol(sale.amount)} al comercio ${m.slice(0, 4)}…${m.slice(-4)} (${cfg.cluster}).`,
      label: settled ? "Venta ya registrada" : `Pagar ${formatSol(sale.amount)}`,
      disabled: Boolean(settled),
    };
    return json(body);
  });

/** Paso 2: recibe la wallet del comprador y devuelve la transacción SIN firmar. */
export const POST = (req: Request) =>
  handle(async () => {
    const cfg = getConfig();
    const sale = parseSale(new URL(req.url), cfg);
    const buyer = parsePublicKey((await readBody(req)).account, "account");
    if (buyer.equals(sale.merchant)) throw new ActionFailure("El comercio no puede comprarse a sí mismo");
    await assertMerchantOnChain(sale.merchant, sale.amount, cfg);
    if (await findSettledPayment(cfg, sale)) throw new ActionFailure("Esta venta ya fue registrada", 409);

    const { blockhash, lastValidBlockHeight } = await cfg.connection.getLatestBlockhash("confirmed");
    const transaction = new Transaction({ feePayer: buyer, blockhash, lastValidBlockHeight }).add(
      ...buildSaleInstructions({ buyer, ...sale }),
    );

    // Simulación sin firmas: detecta saldo insuficiente antes de molestar a la wallet.
    const sim = await cfg.connection.simulateTransaction(transaction);
    if (sim.value.err) {
      console.warn("Simulación fallida", sim.value.err, sim.value.logs);
      throw new ActionFailure("La transacción fallaría. Revisa tu saldo de SOL y que tu wallet esté en la red correcta.", 422);
    }

    return json(
      await createPostResponse({
        fields: {
          type: "transaction",
          transaction,
          message: `Venta #${sale.saleId}: ${formatSol(sale.amount)}`,
          links: { next: { type: "post", href: `/api/actions/sale/verify?${sale.query}` } },
        },
      }),
    );
  });
