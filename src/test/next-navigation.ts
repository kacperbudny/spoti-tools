import { mock } from "bun:test";

let pathname = "/app";

export function setTestPathname(nextPathname: string) {
  pathname = nextPathname;
}

mock.module("next/navigation", () => ({
  usePathname: () => pathname,
  useRouter: () => ({
    push: () => {},
    replace: () => {},
    prefetch: () => {},
    back: () => {},
  }),
}));
