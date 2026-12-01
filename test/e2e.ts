/** Prueba de punta a punta: servidor Next real (requiere `npm run build`) + RPC simulado. Sin red. */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { Keypair, SystemProgram, Transaction } from "@solana/web3.js";
import bs58 from "bs58";
import { assertSafeTransaction } from "../lib/client-check";
import { buildSaleInstructions } from "../lib/instruction";
import { signSale } from "../lib/sale";

const merchant = Keypair.generate(), newMerchant = Keypair.generate(), buyer = Keypair.generate();
const secret = "x".repeat(64);
let chainTx: Transaction | undefined;
let chainErr: unknown = null;

const rpc = createServer(async (req, res) => {
  let raw = "";
  for await (const c of req) raw += c;
  const { id, method, params } = JSON.parse(raw);
  const context = { slot: 1 };
  let result: unknown;
  if (method === "getAccountInfo") {
    result = { context, value: params[0] === merchant.publicKey.toBase58()
      ? { data: ["", "base64"], executable: false, lamports: 1e9, owner: SystemProgram.programId.toBase58(), rentEpoch: 0 }
      : null };
  } else if (method === "getSignaturesForAddress") {
    result = chainTx ? [{ signature: bs58.encode(Buffer.alloc(64, 1)), slot: 1, err: chainErr, memo: null, blockTime: 0, confirmationStatus: "finalized" }] : [];
  } else if (method === "getLatestBlockhash") {
    result = { context, value: { blockhash: bs58.encode(Buffer.alloc(32, 7)), lastValidBlockHeight: 100 } };
  } else if (method === "simulateTransaction") {
    result = { context, value: { err: null, logs: [] } };
  } else if (method === "getTransaction") {
    const m = chainTx!.compileMessage();
    result = {
      slot: 1, blockTime: 0, version: "legacy",
      meta: { err: chainErr, fee: 5000, preBalances: [], postBalances: [], loadedAddresses: { writable: [], readonly: [] } },
      transaction: {
        signatures: [bs58.encode(Buffer.alloc(64, 1))],
        message: {
          header: { numRequiredSignatures: m.header.numRequiredSignatures, numReadonlySignedAccounts: m.header.numReadonlySignedAccounts, numReadonlyUnsignedAccounts: m.header.numReadonlyUnsignedAccounts },
          accountKeys: m.accountKeys.map(String), recentBlockhash: m.recentBlockhash, instructions: m.instructions,
        },
      },
    };
  }
  res.setHeader("content-type", "application/json").end(JSON.stringify({ jsonrpc: "2.0", id, result }));
});

async function main() {
  await new Promise<void>((r) => rpc.listen(8899, r));
  const base = "http://localhost:3123";
  const server = spawn("node_modules/.bin/next", ["start", "-p", "3123"], {
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, APP_URL: base, SOLANA_CLUSTER: "devnet", SOLANA_RPC_URL: "http://localhost:8899",
      MERCHANT_ALLOWLIST: `${merchant.publicKey.toBase58()},${newMerchant.publicKey.toBase58()}`, SALE_LINK_SECRET: secret,
      ACTION_IDENTITY_SECRET: "" },
  });
  let passed = 0;
  const ok = (name: string) => (passed++, console.log("ok -", name));
  try {
    for (let i = 0; i < 60; i++) {
      if (await fetch(`${base}/actions.json`).then((r) => r.ok, () => false)) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    const link = (over: Record<string, string> = {}) => {
      const p = { merchant: merchant.publicKey.toBase58(), saleId: "42", amount: "50000000", exp: String(Math.floor(Date.now() / 1000) + 600), ...over };
      return new URLSearchParams({ ...p, token: signSale(p, { secret, cluster: "devnet" }) }).toString();
    };
    const q = link();
    const url = `${base}/api/actions/sale?${q}`;
    const post = (u: string, body: unknown) => fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    const aj = await fetch(`${base}/actions.json`);
    assert.equal(aj.headers.get("access-control-allow-origin"), "*");
    assert.equal((await aj.json()).rules.length, 2); ok("actions.json + CORS");

    for (const u of [url, `${base}/api/actions/sale/verify?${q}`, `${base}/actions.json`]) {
      const r = await fetch(u, { method: "OPTIONS" });
      assert.ok(r.ok); assert.equal(r.headers.get("access-control-allow-origin"), "*");
    }
    ok("preflight OPTIONS");

    const get = await fetch(url);
    const meta = await get.json();
    assert.equal(get.status, 200, JSON.stringify(meta));
    assert.equal(meta.label, "Pagar 0.05 SOL");
    assert.ok(get.headers.get("x-action-version") && get.headers.get("x-blockchain-ids")); ok("GET metadatos");

    const res = await post(url, { account: buyer.publicKey.toBase58() });
    const body = await res.json();
    assert.equal(res.status, 200, JSON.stringify(body));
    const tx = Transaction.from(Buffer.from(body.transaction, "base64"));
    assert.ok(tx.signatures.every((s) => s.signature === null));
    const sale = { merchant: merchant.publicKey, buyer: buyer.publicKey, saleId: 42n, amount: 50000000n };
    assertSafeTransaction(tx, sale); ok("POST devuelve transacción sin firmar y válida");

    assert.throws(() => assertSafeTransaction(tx, { ...sale, amount: 1n }));
    const evil = Transaction.from(Buffer.from(body.transaction, "base64")).add(SystemProgram.transfer({ fromPubkey: buyer.publicKey, toPubkey: merchant.publicKey, lamports: 1 }));
    assert.throws(() => assertSafeTransaction(evil, sale)); ok("cliente rechaza transacciones alteradas");

    const tampered = new URLSearchParams(q); tampered.set("amount", "1");
    assert.equal((await fetch(`${base}/api/actions/sale?${tampered}`)).status, 403); ok("monto alterado -> 403");
    assert.equal((await fetch(`${base}/api/actions/sale?${link({ merchant: Keypair.generate().publicKey.toBase58() })}`)).status, 403); ok("comercio fuera de lista -> 403");
    assert.equal((await fetch(`${url}&amount=1`)).status, 400); ok("parámetro duplicado -> 400");
    assert.equal((await fetch(`${base}/api/actions/sale?${link({ exp: "1" })}`)).status, 410); ok("enlace expirado -> 410");
    assert.equal((await post(url, { account: "hola" })).status, 400);
    assert.equal((await post(url, { account: merchant.publicKey.toBase58() })).status, 400); ok("cuenta inválida o autocompra -> 400");

    const verifyUrl = new URL(body.links.next.href, base).toString();
    const signature = bs58.encode(Buffer.alloc(64, 1));
    const proof = { account: buyer.publicKey.toBase58(), signature };
    chainTx = tx;
    const v = await post(verifyUrl, proof);
    const done = await v.json();
    assert.equal(v.status, 200, JSON.stringify(done)); assert.equal(done.type, "completed"); ok("verify confirma la venta");

    const after = await (await fetch(url)).json();
    assert.equal(after.disabled, true); assert.equal(after.label, "Venta ya registrada");
    assert.equal((await post(url, { account: buyer.publicKey.toBase58() })).status, 409); ok("venta pagada -> GET deshabilitado, POST 409");

    const other = Keypair.generate().publicKey.toBase58();
    assert.equal((await post(verifyUrl, { account: other, signature })).status, 422); ok("verify rechaza a otro pagador");

    chainErr = { InstructionError: [0, "Custom"] };
    assert.equal((await post(verifyUrl, proof)).status, 422); ok("verify rechaza transacción fallida");
    chainErr = null;
    chainTx = new Transaction({ feePayer: buyer.publicKey, recentBlockhash: tx.recentBlockhash })
      .add(...buildSaleInstructions({ ...sale, amount: 1n }));
    assert.equal((await post(verifyUrl, proof)).status, 422); ok("verify rechaza otra venta/monto");
    assert.equal((await post(verifyUrl, { ...proof, signature: "abc" })).status, 400); ok("firma mal formada -> 400");

    const nm = newMerchant.publicKey.toBase58();
    assert.equal((await fetch(`${base}/api/actions/sale?${link({ merchant: nm, amount: "500000" })}`)).status, 400);
    assert.equal((await fetch(`${base}/api/actions/sale?${link({ merchant: nm, saleId: "7", amount: "1000000" })}`)).status, 200);
    ok("comercio sin fondos: exige monto mínimo para activarlo");

    const page = await fetch(`${base}/venta?${q}`);
    assert.equal(page.status, 200); ok("página /venta responde");
    console.log(`\n${passed} pruebas correctas`);
  } finally {
    server.kill(); rpc.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
