import type { ReactNode } from "react";
import Link from "next/link";
import AuthButton from "./AuthButton";
import "./globals.css";

export const metadata = {
  title: "Sundial",
  description: "Plan which courses to take, term by term, until you graduate. Unofficial tool for ASU students.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            <span className="brand-dot" aria-hidden /> Sundial
          </Link>
          <div className="row">
            <span className="disclaimer">Unofficial. Not affiliated with ASU. Confirm your plan with your advisor.</span>
            <AuthButton />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
