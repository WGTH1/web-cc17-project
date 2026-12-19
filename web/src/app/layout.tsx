import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/AppContext";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "EcoQuest — Play Today, Save Tomorrow",
  description: "เกมภารกิจประหยัดพลังงานและลดคาร์บอน Click Camp 17 (โจทย์ กฟผ.)",
};

export const viewport: Viewport = {
  themeColor: "#5b2bb5",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body className="font-sans antialiased">
        <AppProvider>
          <AppShell>{children}</AppShell>
        </AppProvider>
      </body>
    </html>
  );
}
