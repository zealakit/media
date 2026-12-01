import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./styles.css";

export const metadata: Metadata = {
  title: "@zealakit/media Next.js SSR + CSR Tester",
  description:
    "Verify @zealakit/media-image, @zealakit/media-video, and @zealakit/media-audio in both Next.js Server Components (SSR) and the browser (CSR).",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
