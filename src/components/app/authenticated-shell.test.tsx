import { afterEach, describe, expect, mock, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { mockInstallAffordance } from "@/test/mock-install-affordance";
import { setTestPathname } from "@/test/next-navigation";

mock.module("@/lib/auth/actions", () => ({
  signOut: async () => {},
}));

mockInstallAffordance();

const { AuthenticatedShell } = await import(
  "@/components/app/authenticated-shell"
);

afterEach(cleanup);

describe("AuthenticatedShell", () => {
  test("desktop nav lists Dashboard and Random album destinations", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const nav = screen.getByRole("navigation");
    expect(
      within(nav).getByRole("link", { name: "Dashboard" }).getAttribute("href"),
    ).toBe("/app");
    expect(
      within(nav)
        .getByRole("link", { name: "Random album" })
        .getAttribute("href"),
    ).toBe("/app/random-album");
  });

  test("desktop nav includes Sign-out", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("navigation")).getByRole("button", {
        name: "Sign-out",
      }),
    ).toBeTruthy();
  });

  test("phone Dashboard top bar shows display name and Sign-out", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const topBar = screen.getByRole("banner");
    expect(within(topBar).getByText("Ada")).toBeTruthy();
    expect(
      within(topBar).getByRole("button", { name: "Sign-out" }),
    ).toBeTruthy();
  });

  test("phone Artist playlist top bar is Back to Dashboard only", () => {
    setTestPathname("/app/artist-playlist");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const topBar = screen.getByRole("banner");
    expect(
      within(topBar)
        .getByRole("link", { name: "Back to Dashboard" })
        .getAttribute("href"),
    ).toBe("/app");
    expect(
      within(topBar).queryByRole("button", { name: "Sign-out" }),
    ).toBeNull();
    expect(within(topBar).queryByText("Ada")).toBeNull();
  });

  test("phone Tool top bar is Back to Dashboard only", () => {
    setTestPathname("/app/random-album");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const topBar = screen.getByRole("banner");
    expect(
      within(topBar)
        .getByRole("link", { name: "Back to Dashboard" })
        .getAttribute("href"),
    ).toBe("/app");
    expect(
      within(topBar).queryByRole("button", { name: "Sign-out" }),
    ).toBeNull();
    expect(within(topBar).queryByText("Ada")).toBeNull();
  });

  test("desktop nav attributes Spotify with the Marks", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const logo = within(screen.getByRole("navigation")).getByRole("img", {
      name: "Spotify",
    });
    expect(logo.getAttribute("src")).toBe("/spotify-logo-white.svg");
    expect(logo.getAttribute("width")).toBe("70");
  });

  test("phone Dashboard top bar attributes Spotify with the Marks", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("banner")).getByRole("img", { name: "Spotify" }),
    ).toBeTruthy();
  });

  test("phone Tool top bar attributes Spotify with the Marks", () => {
    setTestPathname("/app/album-ranking");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("banner")).getByRole("img", { name: "Spotify" }),
    ).toBeTruthy();
  });

  test("desktop nav footer explains Install and how to dismiss it", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const nav = screen.getByRole("navigation");
    expect(
      within(nav).getByText("Install as an", { exact: false }),
    ).toBeTruthy();
    expect(within(nav).getByText("Add it to your home screen.")).toBeTruthy();
    expect(within(nav).getByRole("button", { name: "Install" })).toBeTruthy();
    expect(within(nav).getByRole("button", { name: "Hide" })).toBeTruthy();
  });

  test("desktop nav still includes Install on a Tool page", () => {
    setTestPathname("/app/random-album");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("navigation")).getByRole("button", {
        name: "Install",
      }),
    ).toBeTruthy();
  });

  test("phone Tool top bar does not include Install", () => {
    setTestPathname("/app/random-album");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("banner")).queryByRole("button", {
        name: "Install",
      }),
    ).toBeNull();
  });

  test("desktop nav groups tool destinations under a Tools label", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    expect(
      within(screen.getByRole("navigation")).getByText("Tools"),
    ).toBeTruthy();
  });

  test("desktop nav footer shows the user's name and email with a Sign-out control", () => {
    setTestPathname("/app");
    render(<AuthenticatedShell displayName="Ada" email="ada@example.com" />);

    const nav = screen.getByRole("navigation");
    expect(within(nav).getByText("Ada")).toBeTruthy();
    expect(within(nav).getByText("ada@example.com")).toBeTruthy();
    expect(within(nav).getByRole("button", { name: "Sign-out" })).toBeTruthy();
  });
});
