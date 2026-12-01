import { Providers } from "./providers";

export const metadata = { title: "Registro de ventas" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui", display: "grid", placeItems: "center", padding: 16 }}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
