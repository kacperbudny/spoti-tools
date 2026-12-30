# Issue tracker: Linear

Issues and specs for this repo live in Linear. Use the Linear MCP (`plugin-linear-linear`). Do not use GitHub Issues, `gh issue`, or local markdown under `.scratch/` for this repo's work.

Call `DescribeEntityTypes` before selecting fields. Issue parent is `parentIssue`; relations are `relations`. Guessed names such as `parent`, `blockedBy`, and `blocks` are rejected.

## Scope

- **Workspace / team:** `kacperbudny`
- **Project:** `SpotiTools` — only issues in this project are in scope for this repository. Ignore other Linear work.
- New issues are usually created by the maintainer as unrefined ideas. Treat unlabeled SpotiTools issues as incoming triage, not as ready work.
- This is a one-person team. Leave assignees unchanged.
- **PRs as a request surface: no.** GitHub pull requests are not triaged as requests.

## Conventions

Resolve team, project, and issue UUIDs with `RetrieveEntities` or `SearchEntities` before writes that need them. Scope list and create calls to team `kacperbudny` and project `SpotiTools`.

- **Create an issue:** `CreateIssue` with `team: { key: "kacperbudny" }`, `project: { id }` for SpotiTools, `title`, and `description` (markdown). Leave `assignee` unset. New issues should not be treated as specified; leave triage labels off unless a skill is applying a role.
- **Read an issue:** `RetrieveEntities` with `{ type: "Issue", id: "KAC-123" }`. Select `description`, `labels`, `comments`, `parentIssue`, and `relations` when the task needs them.
- **List issues:** `ListIssues` with `view: { type: "Project", projectId }` for SpotiTools, plus the tool's `filter` as needed. Select `title`, `description`, `labels`, `status`, `url`, `createdAt`, `updatedAt` when listing for triage or implementation.
- **Comment:** `PostComment` with `target: { type: "Issue", id }` (issue UUID) and `body` (markdown).
- **Apply / remove labels:** `UpdateIssue` with `issue: { id }` and `labels` as add/remove deltas (`{ type: "add" | "remove", labels: [{ name }] }`).
- **Close (wontfix only, when a skill requires it):** `UpdateIssue` with `issue: { id }` and `state: { type: "canceled" }` (prefer the team's Canceled state). Comment first.

Triage state is **labels**, not Linear workflow status. Leave Todo / In Progress / Done as they are when encoding `needs-triage` or `ready-for-agent`. `ready-for-agent` is the "ready to pick up" signal.

If a triage/category label is missing in Linear, create it with `CreateIssueLabel` (workspace label is fine) before applying it.

A bare identifier like `KAC-123` is a Linear issue. GitHub `#n` is not this tracker.

## When a skill says "publish to the issue tracker"

Create a Linear issue on team `kacperbudny` in project `SpotiTools`.

## When a skill says "fetch the relevant ticket"

`RetrieveEntities` for that identifier, selecting `description` and `comments`.

## Wayfinding operations

Used by `/wayfinder`. The **map** is a parent Linear issue; **child** issues are tickets.

- **Map:** one issue labelled `wayfinder:map`, holding the Notes / Decisions-so-far / Fog body. Create it in SpotiTools.
- **Child ticket:** a Linear sub-issue (`CreateIssue` with `parent: { id }` of the map). Labels: `wayfinder:<type>` (`research` / `prototype` / `grilling` / `task`). Leave assignee unset.
- **Blocking:** `UpdateIssue` `issueRelations` with `isBlockedBy` / `isBlocking` (issue UUIDs). A ticket is unblocked when every blocker is completed or canceled.
- **Frontier query:** retrieve the map's `subIssues`, then retrieve those children for `relations` and state; drop any with an open blocker; first in map order wins.
- **Claim:** leave assignee unset. Record claim in a comment on the ticket instead (session's first write).
- **Resolve:** `PostComment` with the answer, then complete the issue, then append a context pointer to the map's Decisions-so-far.
