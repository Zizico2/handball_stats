import type {
  AppShellProps,
  MobileNavConfig,
} from "@astryxdesign/core/AppShell";
import type { ListItemProps } from "@astryxdesign/core/List";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

let currentPath = "/";
let stateSlots: unknown[] = [];
let stateCursor = 0;
let stateChangedDuringRender = false;

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useState<T>(initial: T | (() => T)) {
      const index = stateCursor++;
      if (!(index in stateSlots)) {
        stateSlots[index] =
          typeof initial === "function" ? (initial as () => T)() : initial;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        const prev = stateSlots[index] as T;
        const resolved =
          typeof next === "function" ? (next as (prev: T) => T)(prev) : next;
        if (!Object.is(prev, resolved)) {
          stateSlots[index] = resolved;
          stateChangedDuringRender = true;
        }
      };
      return [stateSlots[index] as T, setState] as const;
    },
  };
});

vi.mock("next/navigation", () => ({
  usePathname: () => currentPath,
}));

vi.mock("@clerk/nextjs", () => ({
  UserButton: () => null,
}));

vi.mock("@/components/MatchSyncStatus", () => ({
  MatchSyncStatus: () => null,
}));

import ResponsiveDrawer from "@/components/ResponsiveDrawer";

function renderDrawer(): ReactElement<AppShellProps> {
  let element: ReactElement<AppShellProps> | null = null;
  for (let pass = 0; pass < 10; pass++) {
    stateCursor = 0;
    stateChangedDuringRender = false;
    element = ResponsiveDrawer({
      children: null,
      trailingActions: null,
    }) as ReactElement<AppShellProps>;
    if (!stateChangedDuringRender) {
      return element;
    }
  }
  throw new Error("ResponsiveDrawer did not converge during render");
}

function getMobileNavConfig(
  element: ReactElement<AppShellProps>,
): MobileNavConfig {
  const mobileNav = element.props.mobileNav;
  if (!mobileNav || typeof mobileNav !== "object" || !("isOpen" in mobileNav)) {
    throw new Error("Expected AppShell mobileNav config object");
  }
  return mobileNav;
}

function getNavItems(
  element: ReactElement<AppShellProps>,
): Array<ReactElement<ListItemProps>> {
  const sideNav = element.props.sideNav as ReactElement<{
    children: ReactNode;
  }>;
  const list = sideNav.props.children as ReactElement<{
    children: Array<ReactElement<ListItemProps>>;
  }>;
  return list.props.children;
}

function createClickEvent(
  overrides: Partial<MouseEvent<HTMLLIElement>> = {},
): MouseEvent<HTMLLIElement> {
  return {
    altKey: false,
    button: 0,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...overrides,
  } as MouseEvent<HTMLLIElement>;
}

describe("ResponsiveDrawer mobile navigation state", () => {
  beforeEach(() => {
    currentPath = "/";
    stateSlots = [];
    stateCursor = 0;
    stateChangedDuringRender = false;
  });

  test("starts closed and closes automatically when pathname changes", () => {
    let tree = renderDrawer();
    let mobileNav = getMobileNavConfig(tree);
    expect(mobileNav.isOpen).toBe(false);

    mobileNav.onOpenChange?.(true);
    tree = renderDrawer();
    mobileNav = getMobileNavConfig(tree);
    expect(mobileNav.isOpen).toBe(true);

    currentPath = "/create-teams";
    tree = renderDrawer();
    mobileNav = getMobileNavConfig(tree);
    expect(mobileNav.isOpen).toBe(false);

    const items = getNavItems(tree);
    expect(
      items.find((item) => item.props.label === "Teams")?.props.isSelected,
    ).toBe(true);
    expect(
      items.find((item) => item.props.label === "Home")?.props.isSelected,
    ).toBe(false);

    // Navigating back to the previous route must not reopen the drawer.
    currentPath = "/";
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(false);
  });

  test("closes when activating another destination or the currently active route", () => {
    currentPath = "/create-teams";
    let tree = renderDrawer();

    getMobileNavConfig(tree).onOpenChange?.(true);
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(true);

    // Tapping a different route closes the drawer immediately.
    const pastGamesItem = getNavItems(tree).find(
      (item) => item.props.label === "Past Games",
    );
    expect(pastGamesItem?.props.href).toBe("/past-games");
    expect(pastGamesItem?.props.onClick).toBeUndefined();
    pastGamesItem?.props.onClickCapture?.(createClickEvent());
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(false);

    // Reopen on the same route and tap the active route ("Teams").
    getMobileNavConfig(tree).onOpenChange?.(true);
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(true);

    const teamsItem = getNavItems(tree).find(
      (item) => item.props.label === "Teams",
    );
    expect(teamsItem?.props.isSelected).toBe(true);
    teamsItem?.props.onClickCapture?.(createClickEvent());
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(false);
  });

  test("ignores modified or non-primary clicks on navigation items", () => {
    let tree = renderDrawer();
    getMobileNavConfig(tree).onOpenChange?.(true);
    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(true);

    const teamsItem = getNavItems(tree).find(
      (item) => item.props.label === "Teams",
    );
    teamsItem?.props.onClickCapture?.(createClickEvent({ metaKey: true }));
    teamsItem?.props.onClickCapture?.(createClickEvent({ ctrlKey: true }));
    teamsItem?.props.onClickCapture?.(createClickEvent({ shiftKey: true }));
    teamsItem?.props.onClickCapture?.(createClickEvent({ altKey: true }));
    teamsItem?.props.onClickCapture?.(createClickEvent({ button: 1 }));

    tree = renderDrawer();
    expect(getMobileNavConfig(tree).isOpen).toBe(true);
  });
});
