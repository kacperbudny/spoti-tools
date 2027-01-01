# SpotiTools

A toolbox that acts as a signed-in Spotify user. Visitors see a public Landing. Users work in a Dashboard. There is no separate app account.

## Language

In user-facing copy (labels in sentences, errors, descriptions), write domain terms such as album and library in lowercase mid-sentence. They are ordinary English words to the User. Capitalize them only at sentence starts, in Tool names (Random album), or in this glossary. In this glossary, a saved Release is a Library album. Album in copy still means a Release, saved or not.

**Visitor**:
A person looking at the site who has not completed Sign-in.
_Avoid_: Guest, anonymous user

**User**:
A person identified by their Spotify account. Completing Spotify OAuth is how they become a User. The same Spotify account is the same User on every device.
_Avoid_: Account, member, customer, app user

**Landing**:
The public page for Visitors, at `/`. It is not the signed-in product. A signed-in User who opens it is sent to the Dashboard.
_Avoid_: Marketing page, home

**Dashboard**:
The signed-in hub for a User, at `/app`. It shows who they are (Spotify display name), Sign-out, and the Tools they can open. A Visitor who opens a Dashboard or Tool URL is sent to the Landing.
_Avoid_: Panel, logged-in home. Do not call this surface "the App"; `/app` is only the path.

**Tool**:
A named capability a User opens from the Dashboard. Each Tool has its own path under `/app`.
_Avoid_: Feature, widget, app

**Library**:
The albums a User has saved as albums on Spotify. It is not Liked Songs, playlists, or followed artists. Spotify's own "Your Library" screen is a larger mix; that is not this word.
_Avoid_: Collection, catalog, Your Library

**Library album**:
A Release the User has saved in the Library. Every Library item is a Library album.
_Avoid_: Album (as the name of a saved Release), Record

**Release**:
A title in an artist's Discography. Saving it in the Library makes it a Library album.
_Avoid_: Record

**Ranking**:
A User's ordered list of Releases they have placed. Each User has one Ranking. A Release in the Ranking may be unsaved; it is still a Release, and it is a Library album only while it is in the Library.
_Avoid_: Rating, score, tier list, album ranking (as the name of the list)

**Ranked**:
A Release that is in the User's Ranking.
_Avoid_: Rated, scored

**Unranked**:
A Library album that is not in the User's Ranking. Unranked applies to Library albums. An unsaved Release that is not in the Ranking is not called unranked.
_Avoid_: Unrated, new, unseen

**Place**:
Putting a Release into the Ranking at a position the User chooses, or moving a Ranked Release to another position. A newly placed Release does not go to the end unless that is the position the User chose.
_Avoid_: Add to end, append, rate

**Unrank**:
Removing a Release from the Ranking. Remaining Releases close ranks. The Release is no longer Ranked.
_Avoid_: Delete, unsave, remove from library

**Album type**:
How a Release is filed: album, single, or compilation. A Library album has the Album type of the Release the User saved. album means a full-length release. There is no EP type; Spotify files those as album or single. Random album labels that checkbox Single/EP.
_Avoid_: EP, LP (as separate toggle labels on Random album; Single/EP is that tool's label for single)

**Discography**:
The Releases Spotify lists for an artist. It is not the Library.
_Avoid_: Catalog, all songs

**Appearances**:
Releases in a Discography that are someone else's, where this artist is credited on a Track. The checkbox is labeled Appearances.
_Avoid_: Features, appears on, guest spots

**Track**:
A Spotify track on a Release, identified by its Spotify track id. The same recording released again (a single, then its album) has a different Spotify track id and is a different Track.
_Avoid_: Song

**Album ranking**:
The Tool at `/app/album-ranking`. Opening it loads the User's Ranking and fetches live Spotify metadata for those Releases. Unranked view waits until the User asks, then loads Library pages as needed, in Spotify's page order. Place uses a holder: the Release sits there until the User drops it into the Ranking. Unranked Library albums can be filtered by Album type; every type starts on. Ranked and unranked rows show badges for the Album groups that Release belongs to.
_Avoid_: Ranking tool (as the Tool name), collection ranker

**Artist playlist**:
The Tool at `/app/artist-playlist`. It saves one artist's Discography into one private playlist on Spotify, and remembers that playlist for the User and that artist. After an artist is picked, it asks "What do you want to include in your playlist?" The checkboxes are Albums, Singles and EPs, Compilations, and Appearances.
_Avoid_: Discography tool, song saver

**Rewrite**:
Replacing the Tracks in the playlist Artist playlist already created for that artist, after the User confirms.
_Avoid_: Update, sync, refresh

**Random album**:
The Tool at `/app/random-album`. Opening the page does not load the Library or produce a Pick; the User does that from the Tool. The first-time button is labeled Start — that is UI copy, not a domain act. An empty Library crawls Spotify again on the next attempt (the User may have saved albums). If the Library is loaded and nothing matches the selected types, the next draw uses that Library; it does not crawl again. The User can limit draws to Ranked Library albums, Unranked Library albums, or all Library albums; the default is all. Album ranking can open Random album with filters already set, start that load, and draw the first Pick when the load finishes.
_Avoid_: Random album selector, picker, collection picker. Do not name loading the Library or producing a Pick "Start" in code or docs.

**Pick**:
The Library album Random album is showing. Changing Album types or the Ranked / Unranked mode does not change the Pick; only Re-shuffle does. If the Pick is Ranked, Random album shows its place in the Ranking. The Pick shows badges for the Album groups that Release belongs to.
_Avoid_: Result, selection, roll

**Album group**:
A User-named ordered list of Releases. Each User's Album group names are unique, ignoring case, after trim. A Release may belong to several Album groups, and at most once in a given Album group. A newly added Release goes at the end; the User may reorder. An Album group may be empty. An Album group may have a color from a fixed palette.
_Avoid_: Folder, catalog, catalogue, collection, playlist, tag, shelf

**Album grouping**:
The Tool at `/app/album-grouping`. Opening it lists the User's Album groups, newest first. An open group is at `/app/album-grouping/[groupId]`. The User creates, renames, recolors, and deletes Album groups, opens a group, adds Releases by search or paste, reorders, and removes Releases from the group. Album ranking and Random album can add a Release to an Album group and stay on those Tools. Those Tools show Album group badges on a Release: at most 3 names, newest groups first, then +N for the rest.
_Avoid_: Tagging, folders, album groups (as the Tool name)

**Re-shuffle**:
Asking Random album for another Pick from the Library already loaded, using the Album types and Ranked / Unranked mode selected now. There is no Re-shuffle when there is no Pick.
_Avoid_: Reload, refresh, randomize again

**Session**:
The period a User stays signed in on one browser, until Sign-out or Spotify refuses to refresh. Closing the tab does not end it. Other browsers keep their own Session.
_Avoid_: Cookie, JWT, token

**Sign-in**:
The act of completing Spotify OAuth. It turns a Visitor into a User and is the only way into the Dashboard. Cancel or deny leaves them a Visitor on the Landing, with a short error.
_Avoid_: Login with email, register, sign up

**Sign-out**:
Ending this browser's Session only. Other Sessions stay signed in. It does not revoke Spotify's grant. This browser's person is a Visitor again until the next Sign-in.
_Avoid_: Disconnect, unlink, revoke

**Install**:
Adding SpotiTools to a device's home screen or app launcher so it opens in its own window. Only Users see the affordance: on the Dashboard, and on desktop also in the signed-in nav footer. Visitors never see it. Tool pages do not show it.
_Avoid_: Add to Home Screen (as the domain act; platform UI may say that on iOS), PWA

**Installed**:
SpotiTools is already on the home screen, or the User is running it from that entry in standalone (not inside a browser tab). When Installed, the Install affordance is hidden.
_Avoid_: App mode, standalone app
