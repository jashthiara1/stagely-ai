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
  icons: { icon: "/landing/favicon.svg" },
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
            {/* The front page has its own root layout, so this one isn't prefetched. */}
            <Link href="/" prefetch={false} className={styles.mark}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" />
              </svg>
              Stagely
            </Link>
            <nav aria-label="Main" className={styles.links}>
              <Link href="/houses" className={styles.link}>
                Houses
              </Link>
              <Link href="/houses/new" className="btn btn-primary">
                New house
              </Link>
            </nav>
          </div>
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
