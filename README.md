# Solana Actions + Blinks: registro de ventas (sin contrato)

No necesitas desplegar nada ni tener Program ID. La venta se registra con programas que ya existen
en Solana: transferencia de SOL (System Program) + memo `venta:<id>` (Memo Program) + una clave de
referencia única por venta para poder buscarla después.

## Flujo
| Paso | Dónde |
|---|---|
| 1. Describir la venta | `npm run sale` firma el enlace; `GET /api/actions/sale` |
| 2. Enviar la solicitud | `POST /api/actions/sale` con `{ account }` |
| 3. Aprobar en la wallet | `components/SaleBlink.tsx` o un cliente blink |
| 4. Verificar en la blockchain | `POST /api/actions/sale/verify` con `{ account, signature }` |

## Puesta en marcha (devnet, Node 20.9+)
    npm install
    copy .env.example .env.local      (PowerShell: Copy-Item .env.example .env.local)
    notepad .env.local                (completar MERCHANT_ALLOWLIST y SALE_LINK_SECRET)
    npm run dev
    npm run sale -- <WALLET_COMERCIO> 42 1000000     (1000000 lamports = 0.001 SOL)

Abre en el navegador el enlace «Página propia» que imprime el último comando.

## Qué SOL necesitas (devnet)
- Comercio: ninguno. Si su cuenta no existe, el primer pago debe ser de al menos 890,880 lamports.
- Comprador (la wallet que firma): unos 0.01 SOL de devnet para el monto y la comisión (5,000 lamports).

## Archivos
    app/actions.json/route.ts          descubrimiento
    app/api/actions/sale/route.ts      GET, POST, OPTIONS
    app/api/actions/sale/verify/       verificación on-chain
    components/SaleBlink.tsx           botón del frontend
    lib/instruction.ts                 instrucciones de la venta (único archivo a cambiar si usas contrato propio)
    lib/settle.ts                      localiza y valida el pago en la cadena
    lib/validate.ts, lib/sale.ts       seguridad
    lib/http.ts                        CORS y errores
    extras/vite.config.ts              proxy si usas Vite

## Seguridad del comercio (servidor)
1. Base58 canónico y longitud válida.
2. HMAC sobre red, comercio, saleId, monto y expiración (comparación en tiempo constante).
3. Lista de comercios permitidos (`MERCHANT_ALLOWLIST`; en producción, tu base de datos).
4. Dirección sobre la curva (quitar para multisig/PDA).
5. On-chain: si existe, es del System Program y no es ejecutable.
6. Comprador distinto del comercio.
7. Verificación: éxito en cadena, monto exacto al comercio, firmante = cuenta indicada,
   referencia de ESTA venta, y solo el primer pago cuenta.

## Limitaciones del modo sin contrato
- No hay lógica propia en la cadena: el precio y el comercio los controla tu API y el enlace firmado.
  Quien arme la transacción por su cuenta puede pagar, pero tu servidor solo da por buena la que
  cumple todas las comprobaciones de arriba.
- Cualquiera podría incluir la referencia de una venta en una transacción propia para confundir la
  búsqueda: por eso cada candidato se revisa completo (monto, destino, firmante) y no solo su presencia.

## Antes de producción
- HTTPS y `/actions.json` en la raíz del dominio de la página compartida.
- Rate limiting (verify mantiene la petición abierta hasta 45 s) y RPC dedicado.
- Guardar las ventas en tu base de datos de forma idempotente (merchant + saleId) y conciliar en segundo
  plano: si el comprador cierra la pestaña, nadie llama a verify.
- Probar en https://dial.to (requiere URL pública, no localhost) y registrar en Dialect para X.
- Cambiar de red: `SOLANA_CLUSTER`, `SOLANA_RPC_URL` y las variables `NEXT_PUBLIC_*`.
