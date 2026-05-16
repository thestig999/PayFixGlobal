import type { Metadata } from "next";
import { ShieldCheck, WalletCards } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: "PayFix Global",
  description: "Agentic-AI disbursement platform with deterministic payment controls"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <a className="brand" href="/">
            <span className="brandMark">
              <WalletCards size={20} />
            </span>
            <span>
              <strong>PayFix Global</strong>
              <small>Controlled disbursements</small>
            </span>
          </a>
          <nav className="nav">
            <a href="/">Payer</a>
            <a href="/payee">Payee</a>
            <a href="/ops">Ops</a>
          </nav>
          <div className="controlChip">
            <ShieldCheck size={16} />
            <span>Ledger-first</span>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
