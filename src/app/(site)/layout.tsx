import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
// The design kit first, then this page's own styles.
import "../../../public/assets/system.css";
import "../../../public/assets/ui/cards.css";
import "../../../public/assets/layout/layout.css";
import "./site.css";
import KitScripts from "@/components/landing/KitScripts";

const sans = Schibsted_Grotesk({ variable: "--font-sans", subsets: ["latin"] });

const title = "Stagely: virtual staging for listing agents";
const description =
  "Furnish empty rooms, turn a daytime exterior to dusk and make a vertical listing video, all from the photos you already have.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: { type: "website", title, description, images: ["/landing/share.jpg"] },
  twitter: { card: "summary_large_image" },
  icons: { icon: "/landing/favicon.svg" },
  other: { "site-kind": "software", "page-type": "software" },
};

export const viewport: Viewport = { themeColor: "#f5f6f7", viewportFit: "cover" };

// Holds the headline for its one entrance, and lets it show anyway if the script is late.
const enter =
  "document.documentElement.classList.add('m-enter');setTimeout(()=>document.documentElement.classList.add('m-enter-done'),700)";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={sans.variable}
      data-type="software"
      data-radius="soft"
      data-ground="sky"
      data-buttons="solid"
      data-motion=""
      suppressHydrationWarning
    >
      <head>
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/assets/motion/motion.css" />
        <script dangerouslySetInnerHTML={{ __html: enter }} />
      </head>
      <body>
        {children}
        <KitScripts />
      </body>
    </html>
  );
}
