import type { Metadata } from "next";
import "./globals.css";
import "./workspace-theme.css";
export const metadata: Metadata = {
  title: "Calibo AI Academy",
  description:
    "Your academy, connected. Training and Academy Management System.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
