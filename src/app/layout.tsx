import type { Metadata } from "next";
import { themeBootstrap } from "@/lib/theme.js";
import "./tokens.css";
import "./globals.css";
import "./themes.css";
import "./premium.css";
import "./auth.css";
import "./members.css";
import "./guests.css";
import "./care-office.css";
import "./overview-restored.css";
import "@/components/mobile/mobile-care.css";
import "@/components/mobile/mobile-v2.css";
import "./form-controls.css";
import MobileSelect from "@/components/MobileSelect";

export const metadata: Metadata = {
  title: "Vine Branch · Member Care",
  description:
    "Vine Branch Church · Staff and member services.",
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          id="care-theme-init"
          dangerouslySetInnerHTML={{ __html: themeBootstrap }}
        />
      </head>
      <body>
        {children}
        <MobileSelect />
      </body>
    </html>
  );
}
