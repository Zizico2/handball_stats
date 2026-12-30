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
      className="dark"
      suppressHydrationWarning
    >
      <body className="bg-background font-sans text-foreground">
        <ClerkProvider>
          <AuthGatedShell trailingActions={trailingActions}>
            {children}
          </AuthGatedShell>
        </ClerkProvider>
      </body>
    </html>
  );
}
