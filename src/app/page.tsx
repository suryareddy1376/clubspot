import { Inter, Space_Grotesk } from "next/font/google";
import { MainLandingClient } from "@/components/home/MainLandingClient";
import "@/components/home/home.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

// Public landing page contains zero user-specific data, so it can be cached at
// CloudFront edge PoPs (e.g. MAA50 Chennai) for fast TTFB in India.
// Already-signed-in users clicking "Sign in" are automatically redirected to their
// dashboard/events home by /login.
export const revalidate = 3600;

export default function HomePage() {
  return (
    <div className={`${spaceGrotesk.variable} ${inter.variable} home-theme`}>
      <MainLandingClient signedInRole={null} signedInName={null} />
    </div>
  );
}
