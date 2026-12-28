import type { MetadataRoute } from "next";

/** Lets phones add Member Care to the home screen and open it like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Vine Branch Member Care",
    short_name: "VBC Care",
    description: "Vine Branch Church · Member Care, Home Cell and Follow Through.",
    // /open.html sends each person back to the part of the app they use.
    start_url: "/open.html",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#000956",
    theme_color: "#000956",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
