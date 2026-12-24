import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const hanken = Hanken_Grotesk({ variable: "--font-hanken", subsets: ["latin"] });
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin"] });

// Each response carries its own security nonce, so pages cannot be prerendered.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Meeting Action Tracker", template: "%s · Meeting Action Tracker" },
  description: "Turn meeting notes into owned tasks, then see them through to done.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f8" },
    { media: "(prefers-color-scheme: dark)", color: "#111416" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hanken.variable} ${sourceSerif.variable} antialiased`}>
      <body className="min-h-dvh text-sm">{children}</body>
    </html>
  );
}
