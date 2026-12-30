import { Appearance } from "./providers";
export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

import "./globals.css";
import { ClerkProvider } from "@clerk/nextjs";
import AuthGatedShell from "@/components/AuthGatedShell";

export default function RootLayout({
  children,
  trailingActions,
}: Readonly<{
  children: React.ReactNode;
  trailingActions: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      data-astryx-theme="arcazzi"
      suppressHydrationWarning
    >
      <body>
        <Appearance>
          <ClerkProvider>
            <AuthGatedShell trailingActions={trailingActions}>
              {children}
            </AuthGatedShell>
          </ClerkProvider>
        </Appearance>
      </body>
    </html>
  );
}
