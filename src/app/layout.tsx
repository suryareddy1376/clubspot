import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import { ToastProvider } from "@/components/ui/Toast";
import { DevToolsGuard } from "@/components/shared/DevToolsGuard";
import "./globals.css";

// Clean web fallback when Amazon Ember .woff2 files are not placed in public/fonts/.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "ClubSpot | AWS Student Builder Group at KARE",
  description:
    "The official workspace for AWS Student Builder Group at KARE. Organize club events, track attendance, manage members, and access shared club resources.",
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-512.png",
  },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#090a0d" },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem("clubspot-theme");var pref=(p==="light"||p==="dark"||p==="system")?p:"dark";var res=pref==="light"?"light":pref==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):"dark";var el=document.documentElement;el.dataset.theme=res;el.dataset.themePreference=pref;el.classList.toggle("dark",res==="dark");el.classList.toggle("light",res==="light");el.style.colorScheme=res;}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${inter.variable} dark`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:min-h-[44px] focus:rounded-xl focus:bg-[var(--accent-cta)] focus:text-[var(--accent-cta-ink)] button-sm"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <ToastProvider>
            {children}
            <DevToolsGuard />
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
