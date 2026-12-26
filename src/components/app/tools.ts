import { Disc3, ListMusic, ListOrdered } from "lucide-react";

export const TOOLS = [
  {
    href: "/app/random-album",
    name: "Random album",
    description: "A random album from your saved library.",
    icon: Disc3,
  },
  {
    href: "/app/artist-playlist",
    name: "Artist playlist",
    description: "Save an artist's discography to a private playlist.",
    icon: ListMusic,
  },
  {
    href: "/app/album-ranking",
    name: "Album ranking",
    description: "Keep a personal ranking of releases.",
    icon: ListOrdered,
  },
] as const;

export const DASHBOARD_HREF = "/app";
