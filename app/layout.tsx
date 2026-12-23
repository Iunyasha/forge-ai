import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Forge AI · 应用工作台",
  description: "用中文描述你的创意，生成、预览和修改一个可交互的 React 应用。",
  icons: { icon: "/favicon.svg" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
