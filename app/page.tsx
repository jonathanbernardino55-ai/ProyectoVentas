export default function Home() {
  return (
    <main style={{ maxWidth: 520, lineHeight: 1.5 }}>
      <h1>Registro de ventas</h1>
      <p>El servidor está funcionando.</p>
      <p>
        Cada venta tiene su propio enlace firmado. Genéralo en una segunda terminal con:
      </p>
      <pre style={{ background: "#8882", padding: 12, borderRadius: 8, overflowX: "auto" }}>
        npm run sale -- TU_WALLET_COMERCIO 42 1000000
      </pre>
      <p>Abre en el navegador el enlace «Página propia» que imprime ese comando.</p>
    </main>
  );
}
