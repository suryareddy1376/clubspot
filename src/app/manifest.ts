import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ClubSpot - AWS Student Builder Group at KARE",
    short_name: "ClubSpot",
    start_url: "/events",
    display: "standalone",
    background_color: "#090a0d",
    theme_color: "#1d70d4",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "512x512", type: "image/svg+xml" },
    ],
  };
}
