import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/AppContext";
import { AppShell } from "@/components/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "EcoQuest รู้ค่าไฟจากรูปถ่าย",
  description: "เกมภารกิจประหยัดพลังงานและลดคาร์บอน Click Camp 17 (โจทย์ กฟผ.)",
};

export const viewport: Viewport = {
  themeColor: "#03252e",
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
