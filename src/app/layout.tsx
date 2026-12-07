import type { Metadata } from "next";
import Link from "next/link";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";
import styles from "./layout.module.css";

const sans = Schibsted_Grotesk({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Stagely", template: "%s | Stagely" },
  description: "Upload listing photos, sort them, and stage empty rooms.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={sans.variable}>
      <body>
        <a href="#main" className={styles.skip}>
          Skip to content
        </a>
        <header className={styles.bar}>
          <div className={`wrap ${styles.barInner}`}>
            <Link href="/" className={styles.mark}>
              Stagely
            </Link>
            <Link href="/houses/new" className="btn btn-primary">
              New house
            </Link>
          </div>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
