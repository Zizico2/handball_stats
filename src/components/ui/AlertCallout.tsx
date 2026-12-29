import { Stack } from "@astryxdesign/core/Stack";
import type { ReactNode } from "react";
import { Action as Button } from "@/components/ui/Court";

interface AlertCalloutProps {
  variant: "danger" | "warning";
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function AlertCallout({ children, action }: AlertCalloutProps) {
  return (
    <aside role="alert">
      <Stack gap={2}>
        {children}
        {action}
      </Stack>
    </aside>
  );
}
interface AlertCalloutButtonProps {
  children: ReactNode;
  onPress: () => void;
}

export function AlertCalloutButton({
  children,
  onPress,
}: AlertCalloutButtonProps) {
  return (
    <Button size="sm" variant="primary" onClick={onPress}>
      {children}
    </Button>
  );
}
