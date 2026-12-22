import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import { env } from "@/env";

export const PLACEHOLDER_EMAIL_DOMAIN = "spotify.invalid";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  socialProviders: {
    spotify: {
      clientId: env.SPOTIFY_CLIENT_ID,
      clientSecret: env.SPOTIFY_CLIENT_SECRET,
      disableDefaultScope: true,
      // Spotify no longer returns `email` from GET /me (Feb 2026 API changes),
      // but Better Auth requires one, so fall back to a reserved-TLD placeholder.
      mapProfileToUser: (profile) => ({
        email: profile.email || `${profile.id}@${PLACEHOLDER_EMAIL_DOMAIN}`,
      }),
      scope: [
        "user-read-private",
        "user-library-read",
        "playlist-read-private",
        "playlist-modify-public",
        "playlist-modify-private",
      ],
    },
  },
  plugins: [nextCookies()],
});
