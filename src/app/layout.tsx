import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { Toaster } from "react-hot-toast";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-serif",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "IMTS - Cosmopolitan University Abuja",
  description: "Internal Memo Tracker System for Cosmopolitan University Abuja.",
  applicationName: "IMTS",
  // Installed on iPhone / iPad from Safari's "Add to Home Screen"
  appleWebApp: { capable: true, title: "IMTS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0b2a5b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

import GoogleAuthProvider from "@/components/providers/GoogleAuthProvider";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the dashboard sets data-sidebar on <html> before React loads
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${sourceSerif.variable} font-sans antialiased`}
      >
        <Toaster position="top-right" toastOptions={{ duration: 4000, style: { borderRadius: '1rem', background: '#fff', color: '#0b2a5b', fontWeight: 'bold' } }} />
        <GoogleAuthProvider>
          {children}
        </GoogleAuthProvider>
      </body>
    </html>
  );
}
