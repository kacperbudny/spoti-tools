import * as z from "zod";

export const spotifyAlbumTypeSchema = z.enum([
  "album",
  "single",
  "compilation",
]);

export const spotifyAlbumSchema = z.object({
  id: z.string(),
  name: z.string(),
  album_type: spotifyAlbumTypeSchema,
  artists: z.array(z.object({ name: z.string() })),
  release_date: z.string(),
  images: z.array(z.object({ url: z.string() })),
  external_urls: z.object({
    spotify: z.string(),
  }),
});

export const spotifySavedAlbumItemSchema = z.object({
  album: spotifyAlbumSchema,
});

export const spotifyLibraryContainsSchema = z.array(z.boolean());

export const spotifySavedAlbumsPageSchema = z.object({
  items: z.array(spotifySavedAlbumItemSchema),
  total: z.number(),
  next: z.string().nullable(),
});

export const spotifyArtistSchema = z.object({
  id: z.string(),
  name: z.string(),
  images: z.array(z.object({ url: z.string() })),
});

export const spotifyAlbumSearchSchema = z.object({
  albums: z.object({
    items: z.array(spotifyAlbumSchema.nullable()),
  }),
});

export const spotifyArtistSearchSchema = z.object({
  artists: z.object({
    items: z.array(spotifyArtistSchema),
  }),
});

export const spotifyAlbumGroupSchema = z.enum([
  "album",
  "single",
  "compilation",
  "appears_on",
]);

export const spotifyReleaseDatePrecisionSchema = z.enum([
  "year",
  "month",
  "day",
]);

export const spotifyArtistAlbumSchema = z.object({
  id: z.string(),
  name: z.string(),
  release_date: z.string(),
  release_date_precision: spotifyReleaseDatePrecisionSchema,
  images: z.array(z.object({ url: z.string() })).nullish(),
});

export const spotifyArtistAlbumsPageSchema = z.object({
  items: z.array(spotifyArtistAlbumSchema),
  next: z.string().nullable(),
});

export const spotifyAlbumTrackSchema = z.object({
  id: z.string().nullable(),
  disc_number: z.number(),
  track_number: z.number(),
  artists: z.array(z.object({ id: z.string().optional() })),
});

export const spotifyAlbumTracksPageSchema = z.object({
  items: z.array(spotifyAlbumTrackSchema),
  next: z.string().nullable(),
});

export const spotifyCreatedPlaylistSchema = z.object({
  id: z.string(),
  external_urls: z.object({
    spotify: z.string(),
  }),
});

export const spotifyPlaylistRefSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const spotifyUserIdSchema = z.object({ id: z.string().min(1) });

export const spotifyPlaylistsPageSchema = z.object({
  items: z.array(
    spotifyPlaylistRefSchema.extend({
      id: z.string().min(1),
      description: z.string().nullable(),
      owner: spotifyUserIdSchema,
    }),
  ),
  next: z.string().nullable(),
});

export const spotifyPlaylistSnapshotSchema = z.object({
  snapshot_id: z.string(),
});

export const spotifyPlaylistImagesSchema = z.array(
  z.object({
    url: z.string(),
  }),
);

export type SpotifyAlbumType = z.infer<typeof spotifyAlbumTypeSchema>;
export type SpotifyAlbum = z.infer<typeof spotifyAlbumSchema>;
export type SpotifyAlbumSearch = z.infer<typeof spotifyAlbumSearchSchema>;
export type SpotifySavedAlbumItem = z.infer<typeof spotifySavedAlbumItemSchema>;
export type SpotifySavedAlbumsPage = z.infer<
  typeof spotifySavedAlbumsPageSchema
>;
export type SpotifyArtist = z.infer<typeof spotifyArtistSchema>;
export type SpotifyArtistSearch = z.infer<typeof spotifyArtistSearchSchema>;
export type SpotifyAlbumGroup = z.infer<typeof spotifyAlbumGroupSchema>;
export type SpotifyArtistAlbum = z.infer<typeof spotifyArtistAlbumSchema>;
export type SpotifyArtistAlbumsPage = z.infer<
  typeof spotifyArtistAlbumsPageSchema
>;
export type SpotifyAlbumTrack = z.infer<typeof spotifyAlbumTrackSchema>;
export type SpotifyAlbumTracksPage = z.infer<
  typeof spotifyAlbumTracksPageSchema
>;
export type SpotifyPlaylistRef = z.infer<typeof spotifyPlaylistRefSchema>;
export type SpotifyCreatedPlaylist = z.infer<
  typeof spotifyCreatedPlaylistSchema
>;
