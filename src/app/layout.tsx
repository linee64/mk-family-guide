import type { Metadata } from "next";
import { Manrope, Montserrat_Alternates, Source_Serif_4, Unbounded } from "next/font/google";
import "./globals.css";

const sans = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-sans",
  weight: ["400", "500", "600", "700"],
});

const serif = Source_Serif_4({
  subsets: ["latin", "cyrillic"],
  variable: "--font-serif",
  weight: ["400", "500", "600", "700"],
});

// Unbounded is the display face; it lacks most Kazakh letters, so Montserrat Alternates
// (full Kazakh alphabet + ₸) is the per-glyph fallback.
const display = Unbounded({
  subsets: ["latin", "cyrillic"],
  variable: "--font-display",
  weight: ["500", "600", "700"],
});

const displayAlt = Montserrat_Alternates({
  subsets: ["latin", "cyrillic"],
  variable: "--font-display-alt",
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "MK Family — AI-гид по ресторанам",
  description: "WhatsApp и веб-чат гид по 8 ресторанам MK Family в Актобе.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className={`${sans.variable} ${serif.variable} ${display.variable} ${displayAlt.variable} antialiased`}>{children}</body>
    </html>
  );
}
