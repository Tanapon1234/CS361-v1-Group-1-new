import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Analytics } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";

// Latin uses Plus Jakarta Sans per design #30; Thai text falls back to Noto Sans Thai.
// Both are variable fonts (SIL Open Font License, see app/fonts) bundled with the app, so a
// build never downloads fonts from Google.
const plusJakarta = localFont({
  src: "./fonts/PlusJakartaSans-latin-variable.woff2",
  variable: "--font-plus-jakarta",
  weight: "200 800",
  display: "swap",
});

const notoSansThai = localFont({
  src: "./fonts/NotoSansThai-thai-variable.woff2",
  variable: "--font-noto-thai",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "คณาจารย์ | Computer Science Department",
    template: "%s | Computer Science Department",
  },
  description:
    "รายชื่อคณาจารย์ ภาควิชาวิทยาการคอมพิวเตอร์ คณะวิทยาศาสตร์และเทคโนโลยี มหาวิทยาลัยธรรมศาสตร์",
  applicationName: "CS Faculty Directory",
  keywords: [
    "Computer Science",
    "Faculty",
    "Faculty Directory",
    "คณาจารย์",
    "วิทยาการคอมพิวเตอร์",
    "Thammasat University",
  ],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#c3002f",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="th"
      className={`${plusJakarta.variable} ${notoSansThai.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-white">
        {/* Skip link — a11y: lets keyboard users jump past nav to main content */}
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          ข้ามไปยังเนื้อหาหลัก
        </a>
        <Header />
        {/* The site's single <main> landmark — pages must not nest another one */}
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <Footer />
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  );
}
