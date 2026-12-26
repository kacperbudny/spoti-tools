# Ranking persists IDs, not a Library mirror

KAC-15's durable Library mirror was canceled under a reading of Spotify's Developer Terms. Album ranking still needs a User's order to survive Sessions. We persist User-authored ranking fields keyed by Spotify album ID, fetch titles, artists, covers, and Library membership live, and do not store album metadata or a Library snapshot.

**Considered options:** Persist ranking IDs only (chosen). Session-only ranking. Park ranking until the Terms are clearer. Persist ranking plus a Library or metadata mirror.
