import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Small-to-Big RAG Explorer | AI Ops Lab 2",
  description:
    "Interactive Next.js frontend for Parent-Child Document Chunking and Small-to-Big Retrieval.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
