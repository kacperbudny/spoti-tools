# Architecture

## Existing tools

Use a library, module, or primitive the repo already has when it covers the job. Check `package.json`, `src/lib/`, `src/components/ui/`, and a nearby feature before writing a custom equivalent.

## Colocation

Colocate whenever possible: keep code in the module that uses it. A small error class, type, constant, schema, or helper used by one module (or one module plus its caller) lives in that module's file, exported if the caller needs it. Don't create a separate `errors.ts`, `types.ts`, or `utils.ts` for a single consumer.

Extract to its own file or a shared location (`src/lib/<area>/`, `src/hooks/`) only when it is reused by multiple unrelated modules or the file becomes hard to read. Tests sit next to the file they test.

Import a type, constant, or helper from the module that defines it. Do not re-export another module's symbols (`export { Foo } from "./foo"`, `export type { Foo }`).

## External APIs

Keep each external HTTP API in its own module under `src/lib/<vendor>/`: the client, vendor types, and mapping into app types. Feature code (`src/lib/<feature>/`) imports that module when it needs the vendor.

Call the vendor module directly. Extra interfaces and wiring earn their keep only when a second implementation exists.
