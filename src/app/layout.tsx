import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tasks — commitments and daily activity",
  description: "A calm workspace for commitments, calendar, and the day's work.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
