import "./styles.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "@zealakit/media — Next.js App Router Studio",
};

export default function RootLayout({
  children,
}: {
  readonly children: ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
