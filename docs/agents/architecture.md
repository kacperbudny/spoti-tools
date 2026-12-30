# Architecture

## Existing tools

Use a library, module, or primitive the repo already has when it covers the job. Check `package.json`, `src/lib/`, `src/components/ui/`, and a nearby feature before writing a custom equivalent.

## Colocation

Colocate whenever possible: keep code in the module that uses it. Files in one feature folder (`src/components/<feature>/`, `src/lib/<feature>/`) are one module for this rule. A small error class, type, constant, schema, or helper used only inside that folder lives in the consumer that owns the behavior, exported if a sibling needs it. When splitting a large file, move each helper into that consumer.

Don't create a separate `errors.ts`, `types.ts`, `utils.ts`, `*-keys.ts`, or `*-updates.ts` for helpers that stay inside one feature.

Extract to its own file or a shared location (`src/lib/<area>/`, `src/hooks/`) only when it is reused across features or the consumer file becomes hard to read. Tests sit next to the file they test.

Import a type, constant, or helper from the module that defines it. Do not re-export another module's symbols (`export { Foo } from "./foo"`, `export type { Foo }`).

## External APIs

Keep each external HTTP API in its own module under `src/lib/<vendor>/`: the client, vendor types, and mapping into app types. Feature code (`src/lib/<feature>/`) imports that module when it needs the vendor.

Call the vendor module directly. Extra interfaces and wiring earn their keep only when a second implementation exists.
