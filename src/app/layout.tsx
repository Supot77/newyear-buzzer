import type { Metadata, Viewport } from "next";
import { Noto_Sans_Thai } from "next/font/google";
import "./globals.css";

const notoSansThai = Noto_Sans_Thai({
  subsets: ["thai", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-noto-thai",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Game Show Buzzer | ระบบกดปุ่มแย่งสิทธิ์ตอบคำถาม",
  description: "ระบบกดปุ่มแย่งสิทธิ์ตอบคำถามแบบเรียลไทม์ รองรับโหมดทีม โหมดเดี่ยว และแข่งความเร็ว",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="th" className={notoSansThai.variable}>
      <body>{children}</body>
    </html>
  );
}
