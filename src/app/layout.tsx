import type { Metadata } from "next";
import { Archivo, Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider, THEME_SCRIPT } from "@/lib/theme-mode";

/**
 * Display face: Archivo at 900 — heavy grotesque for headlines, big
 * numbers and kickers.
 */
const archivo = Archivo({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["700", "800", "900"],
});

/** Mono kickers: JetBrains Mono 600/700. */
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["600", "700"],
});

const inter = Inter({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const SITE_URL = "https://moneymoves-ecru.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "MoneyMoves — Your Year in Banking, Wrapped",
  description:
    "Upload your bank statement and get your year in banking, Wrapped style: totals, top merchants, a Bank Score and a persona. OPay, PalmPay, GTBank, Access, Zenith, any bank. Your statement never leaves your phone.",
  icons: { icon: "/favicon.svg" },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "MoneyMoves",
    title: "MoneyMoves — Your Year in Banking, Wrapped",
    description:
      "Upload your bank statement and get your year in banking, Wrapped style. Your statement never leaves your phone.",
    images: [
      {
        url: "/og.png",
        width: 1200,
        height: 630,
        alt: "MoneyMoves — Your year in banking, wrapped.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "MoneyMoves — Your Year in Banking, Wrapped",
    description:
      "Upload your bank statement and get your year in banking, Wrapped style. Your statement never leaves your phone.",
    images: ["/og.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${archivo.variable} ${jetbrainsMono.variable} ${inter.variable} h-full antialiased`}
    >
      <head>
        {/* Apply the saved/system theme before first paint — no flash. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full bg-[#F1F5EE] font-sans text-[#122019] dark:bg-[#07130D] dark:text-white">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
