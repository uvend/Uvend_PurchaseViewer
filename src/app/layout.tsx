import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { NotificationSound } from "@/components/communications/notification-sound";
import { SiteLoadingBanner } from "@/components/site-loading";
import { ThemeSync } from "@/components/theme-sync";
import "./globals.css";

const themeBootScript = `(function(){try{var t=localStorage.getItem("uvend-theme");if(t==="night"||t==="finance"||t==="default")document.documentElement.dataset.theme=t}catch(e){}})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Covara Manager",
  description: "Communication, operations, vending, accounting, reporting, and analytics",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1c3d",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased`}>
        <ThemeSync />
        <NotificationSound />
        <SiteLoadingBanner />
        {children}
      </body>
    </html>
  );
}
