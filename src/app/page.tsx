import { MainLandingClient } from "@/components/home/MainLandingClient";

// Public landing page contains zero user-specific data, so it can be cached at
// CloudFront edge PoPs (e.g. MAA50 Chennai) for fast TTFB in India.
// Already-signed-in users clicking "Sign in" are automatically redirected to their
// dashboard/events home by /login.
export const revalidate = 3600;

export default function HomePage() {
  return <MainLandingClient signedInRole={null} signedInName={null} />;
}
