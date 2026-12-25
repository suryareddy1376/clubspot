import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ClubSpot by AWS Group",
    short_name: "ClubSpot",
    start_url: "/events",
    display: "standalone",
    background_color: "#010102",
    theme_color: "#010102",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "512x512", type: "image/svg+xml" },
    ],
  };
}
