import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "RTTA — Requirement-to-Test Agent",
  description: "Analyse software requirements and turn them into reviewable test cases with an LLM.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} ${inter.className} bg-[#020502] text-white antialiased`}>{children}</body>
    </html>
  );
}
