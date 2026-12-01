"use client";

import { Buffer } from "buffer";
import { useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey, Transaction } from "@solana/web3.js";
import type { ActionGetResponse, ActionPostResponse, CompletedAction } from "@solana/actions";
import { assertSafeTransaction } from "@/lib/client-check";

type Status = "idle" | "building" | "signing" | "verifying" | "done";

const STATUS_TEXT: Partial<Record<Status, string>> = {
  building: "Preparando transacción…",
  signing: "Aprueba en tu wallet…",
  verifying: "Verificando en la blockchain…",
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.message ?? `Error ${res.status}`), { status: res.status });
  return body as T;
}

const post = <T,>(url: string, body: object) =>
  request<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** `query` es la cadena firmada del enlace: merchant, saleId, amount, exp, token. */
export function SaleBlink({ query }: { query: string }) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const { setVisible } = useWalletModal();
  const [action, setAction] = useState<ActionGetResponse | CompletedAction>();
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>();
  // Si ya se envió, se reintenta la verificación; nunca se vuelve a cobrar.
  const [sent, setSent] = useState<{ signature: string; account: string; next: string }>();

  useEffect(() => {
    const ctrl = new AbortController();
    request<ActionGetResponse>(`/api/actions/sale?${query}`, { signal: ctrl.signal })
      .then(setAction)
      .catch((e) => !ctrl.signal.aborted && setError(e.message));
    return () => ctrl.abort();
  }, [query]);

  async function verify(tx: NonNullable<typeof sent>) {
    setStatus("verifying");
    setAction(await post<CompletedAction>(tx.next, { account: tx.account, signature: tx.signature }));
    setStatus("done");
  }

  async function run() {
    setError(undefined);
    try {
      if (sent) return await verify(sent);
      if (!publicKey) return setVisible(true);

      setStatus("building");
      const account = publicKey.toBase58();
      const res = await post<ActionPostResponse>(`/api/actions/sale?${query}`, { account });
      if (res.type !== "transaction" || res.links?.next.type !== "post") throw new Error("Respuesta no soportada");
      const next = new URL(res.links.next.href, window.location.origin);
      if (next.origin !== window.location.origin) throw new Error("Callback de otro origen rechazado");

      const transaction = Transaction.from(Buffer.from(res.transaction, "base64"));
      const params = new URLSearchParams(query);
      assertSafeTransaction(transaction, {
        buyer: publicKey,
        merchant: new PublicKey(params.get("merchant")!),
        saleId: BigInt(params.get("saleId")!),
        amount: BigInt(params.get("amount")!),
      });

      setStatus("signing");
      const signature = await sendTransaction(transaction, connection); // paso 3
      const info = { signature, account, next: next.pathname + next.search };
      setSent(info);
      await verify(info);
    } catch (e) {
      setStatus("idle");
      setError(e instanceof Error ? e.message : "No se pudo completar");
      // Falló en la cadena o no corresponde: se permite construir una nueva.
      if ((e as { status?: number }).status === 422) setSent(undefined);
    }
  }

  if (!action) return <p role="status">{error ?? "Cargando venta…"}</p>;

  const busy = status !== "idle" && status !== "done";
  return (
    <article style={{ maxWidth: 360, border: "1px solid #8884", borderRadius: 16, padding: 20 }}>
      <img src={action.icon} alt="" width={64} height={64} />
      <h2>{action.title}</h2>
      <p>{action.description}</p>
      {action.type !== "completed" && (
        <button onClick={run} disabled={busy || action.disabled} style={{ width: "100%", padding: 12 }}>
          {STATUS_TEXT[status] ?? (sent ? "Volver a verificar" : publicKey || action.disabled ? action.label : "Conectar wallet")}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {sent && (
        <p>
          <a
            href={`https://explorer.solana.com/tx/${sent.signature}${process.env.NEXT_PUBLIC_SOLANA_CLUSTER === "mainnet" ? "" : "?cluster=devnet"}`}
            target="_blank"
            rel="noreferrer"
          >
            Ver en el explorador
          </a>
        </p>
      )}
    </article>
  );
}
