# React components and hooks

## Custom hooks

Move non-trivial state, data fetching, and event handlers out of components into custom hooks. Components should mostly render UI from hook return values.

Colocate feature hooks next to the component that uses them (e.g. `use-random-album.ts` beside `stage.tsx`). Extract shared hooks to `src/hooks/` only when reused across features.

## Server state

Tool hooks load and mutate server data with TanStack Query (`@tanstack/react-query`). The app already mounts `QueryClientProvider` in `src/app/providers.tsx`.

- One resource: `useQuery`
- Sequential pages: `useInfiniteQuery`
- Writes: `useMutation`

Keep cache, retry, loading, and error state on the query. Match a nearby Tool hook when the visit needs the same cache lifetime.

## File layout

In component and hook files, put the **main export at the top** and **private helpers at the bottom**:

1. Imports
2. Exported component or hook
3. Non-exported helpers, subcomponents, and constants

Do not place helpers above the main export.
