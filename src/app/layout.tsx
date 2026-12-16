import type { ReactNode } from "react";
import Link from "next/link";
import UserMenu from "./UserMenu";
import Logo from "./Logo";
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
            <Logo size={30} /> Sundial
          </Link>
          <div className="row" style={{ gap: 16 }}>
            <span className="disclaimer">Unofficial · not affiliated with ASU · confirm your plan with your advisor</span>
            <UserMenu />
          </div>
        </header>
        {children}
        <footer className="site-footer small-text muted">
          <p>
            Built from ASU’s public catalog, class schedules and degree checksheets. Section times and seats stay in ASU’s
            Schedule Planner.
          </p>
          <p>
            © {new Date().getFullYear()} Van Den Pham · Questions? <a href="mailto:vpham128@asu.edu">vpham128@asu.edu</a> ·{" "}
            <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link>
          </p>
        </footer>
      </body>
    </html>
  );
}
