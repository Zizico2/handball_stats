"use client";
import { BottomSheet } from "@astryxdesign/core/BottomSheet";
import { Button } from "@astryxdesign/core/Button";
import { Dialog } from "@astryxdesign/core/Dialog";
import { Layout } from "@astryxdesign/core/Layout";
import { Stack, StackItem } from "@astryxdesign/core/Stack";
import { borderVars, colorVars } from "@astryxdesign/core/theme/tokens.stylex";
import * as stylex from "@stylexjs/stylex";
import {
  type ComponentProps,
  type ReactNode,
  useSyncExternalStore,
} from "react";

const styles = stylex.create({
  save: {
    position: "sticky",
    bottom: 0,
    zIndex: 1,
    backgroundColor: colorVars["--color-background-surface"],
    borderTopWidth: borderVars["--border-width"],
    borderTopStyle: "solid",
    borderTopColor: colorVars["--color-border"],
    paddingTop: 12,
    paddingBottom: 4,
  },
  action: {
    minHeight: 44,
    height: "auto",
    whiteSpace: "normal",
    paddingInline: 10,
  },
  tile: {
    minHeight: 56,
    width: "100%",
    paddingInline: 4,
    overflowWrap: "anywhere",
    whiteSpace: "normal",
  },
  overrun: { backgroundColor: colorVars["--color-warning-muted"] },
  time: {
    fontSize: "2rem",
    fontVariantNumeric: "tabular-nums",
    lineHeight: 1.2,
  },
  foot: { paddingBottom: "max(12px, env(safe-area-inset-bottom))" },
  name: {
    fontSize: 13,
    lineHeight: 1.15,
    whiteSpace: "normal",
    overflowWrap: "anywhere",
  },
});
export function Action({
  children,
  tile = false,
  ...props
}: Omit<ComponentProps<typeof Button>, "label"> & {
  children: ReactNode;
  tile?: boolean;
}) {
  return (
    <Button
      {...props}
      xstyle={[styles.action, tile && styles.tile, props.xstyle]}
      label={
        typeof children === "string" ? children : (props["aria-label"] ?? "")
      }
    >
      {children}
    </Button>
  );
}
export function PlayerLabel({
  number,
  name,
}: {
  number: number;
  name: string;
}) {
  return (
    <Stack align="center">
      <strong>#{number} </strong>
      <span {...stylex.props(styles.name)}>{name}</span>
    </Stack>
  );
}
export function Digits({
  children,
  overrun,
}: {
  children: ReactNode;
  overrun?: boolean;
}) {
  return (
    <strong
      role="timer"
      aria-label="Match clock"
      {...stylex.props(styles.time, overrun && styles.overrun)}
    >
      {children}
    </strong>
  );
}
export function Footer({ children }: { children: ReactNode }) {
  return (
    <Stack gap={2} padding={4} xstyle={styles.foot}>
      {children}
    </Stack>
  );
}
export function Page({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <Layout height="auto" padding={4} contentWidth={880}>
      <Stack padding={4} gap={4}>
        <h1>{title}</h1>
        {children}
      </Stack>
    </Layout>
  );
}
const wide = "(min-width: 900px)";
function subscribe(update: () => void) {
  const media = matchMedia(wide);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
export function useDesktop() {
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(wide).matches,
    () => false,
  );
}
export function Picker({
  title,
  isOpen,
  onClose,
  onBack,
  children,
  footer,
}: {
  title: string;
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const desktop = useDesktop();
  if (!isOpen) return null;
  const props = {
    isOpen,
    onOpenChange: (open: boolean) => {
      if (!open) onClose();
    },
  };
  const body = (
    <Stack gap={3} padding={3}>
      <Stack direction="horizontal" justify="between" align="center" gap={2}>
        {onBack && (
          <StackItem size="static">
            <Action variant="ghost" onClick={onBack}>
              Back
            </Action>
          </StackItem>
        )}
        <StackItem size="fill">
          <h2>{title}</h2>
        </StackItem>
        <StackItem size="static">
          <Action variant="ghost" onClick={onClose}>
            Close
          </Action>
        </StackItem>
      </Stack>
      {children}
      {footer && <Stack xstyle={styles.save}>{footer}</Stack>}
    </Stack>
  );
  return desktop ? (
    <Dialog {...props} width={560} aria-label={title}>
      {body}
    </Dialog>
  ) : (
    <BottomSheet height="hug" padding={1} {...props} label={title}>
      {body}
    </BottomSheet>
  );
}
