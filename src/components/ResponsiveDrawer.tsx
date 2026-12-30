"use client";
import { AppShell } from "@astryxdesign/core/AppShell";
import { List, ListItem } from "@astryxdesign/core/List";
import { SideNav } from "@astryxdesign/core/SideNav";
import { Stack } from "@astryxdesign/core/Stack";
import { TopNav } from "@astryxdesign/core/TopNav";
import { UserButton } from "@clerk/nextjs";
import { History, House, Plus, Timer, Users } from "lucide-react";
import { usePathname } from "next/navigation";
import { MatchSyncStatus } from "./MatchSyncStatus";

const pages = [
  ["/", "Home", House],
  ["/active-game", "Active Game", Timer],
  ["/new-game", "New Game", Plus],
  ["/create-teams", "Teams", Users],
  ["/past-games", "Past Games", History],
] as const;
export default function ResponsiveDrawer({
  children,
  trailingActions,
}: {
  children: React.ReactNode;
  trailingActions: React.ReactNode;
}) {
  const path = usePathname();
  return (
    <AppShell
      height="fill"
      contentPadding={0}
      topNav={
        <TopNav
          label="Arcazzi"
          heading="Arcazzi"
          endContent={
            <Stack direction="horizontal" align="center" gap={2}>
              <MatchSyncStatus />
              {trailingActions}
              <UserButton
                appearance={{
                  elements: {
                    userButtonTrigger: { minWidth: 44, minHeight: 44 },
                  },
                }}
              />
            </Stack>
          }
        />
      }
      sideNav={
        <SideNav aria-label="Pages">
          <List>
            {pages.map(([href, label, Icon]) => (
              <ListItem
                key={href}
                href={href}
                label={label}
                startContent={<Icon size={20} />}
                isSelected={path === href || path.startsWith(`${href}/`)}
              />
            ))}
          </List>
        </SideNav>
      }
    >
      {children}
    </AppShell>
  );
}
