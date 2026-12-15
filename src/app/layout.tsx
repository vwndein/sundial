import type { ReactNode } from "react";

export const metadata = {
  title: "Sundial",
  description: "Plan which courses to take, term by term, until you graduate. Unofficial tool for ASU students.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>{children}</body>
    </html>
  );
}
