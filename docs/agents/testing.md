# Tests (Bun)

Run the suite with `bun run test` (see `package.json`). That command passes `--isolate`, so each file gets a fresh module map. Preloads: `happydom.ts`, `src/test/next-link.ts` (`bunfig.toml`).

## Module mocks stay inside one file

`bun run test` uses `--isolate`. A `mock.module()` in one file does not reach the next file. Bare `bun test` does not isolate, and file discovery order then decides which file sees the mock.

Inside one file, `mock.module()` still replaces that module for the rest of the file.

- **`mock.restore()` does not undo `mock.module()`** ([Bun mocks](https://bun.sh/docs/test/mocks)). `afterAll` / `afterEach` cleanup fixes `spyOn` and `mock()`; it does **not** reliably reset module overrides.
- **Static imports bind at file load time.**
- **Top level vs `describe`:** both register an override for that file; `describe` only changes *when* it runs, not *scope*.

## Where to mock

| Mock target | Use when |
|-------------|----------|
| **Component hook or UI boundary** (`useInstallAffordance`, etc.) | Component tests need controlled behavior without touching shared lib modules. |
| **`@/lib/...` in unit tests** | Prefer real implementations; use `spyOn` on instances when you must stub I/O. |
| **`mock.module("@/lib/...")` from component tests** | **Avoid** — later tests in that file, and a bare `bun test` run, still import the mock. |

Example: `src/test/mock-install-affordance.ts` mocks `@/components/app/use-install-affordance` so Install UI tests stay visible without mocking `@/lib/install/install-action`.

Shared Next.js shims belong in preload (e.g. `src/test/next-link.ts`), not duplicated per file.

## Stronger isolation

`--isolate` is already on in `bun run test`. Do not drop it to speed up a local run; a later file can then import a hook or client that an earlier file mocked.
