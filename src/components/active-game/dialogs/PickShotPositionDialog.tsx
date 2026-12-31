import { Stack } from "@astryxdesign/core/Stack";
import { Action as Button } from "@/components/ui/Court";
import { ListSelectionModal } from "@/components/ui/ListSelectionModal";
import type { ShotPosition } from "@/datamodel";
import { shotPosition } from "@/datamodel";

interface PickShotPositionDialogProps {
  open: boolean;
  onPickShotPosition: (position: ShotPosition | null) => void;
  onSkip: () => void;
}

export function PickShotPositionDialog({
  open,
  onPickShotPosition,
  onSkip,
}: PickShotPositionDialogProps) {
  if (!open) return null;
  return (
    <Stack gap={2}>
      <ListSelectionModal
        isOpen={open}
        options={shotPosition.options.map((option) => ({
          text: option
            .replace(/([a-z])([A-Z])/g, "$1 $2")
            .replace(/^[a-z]/, (letter) => letter.toUpperCase()),
          key: option,
          value: option,
        }))}
        title="Pick Shot Position"
        onPickOption={onPickShotPosition}
      />
      <Button variant="ghost" onClick={onSkip}>
        Skip / Unknown
      </Button>
    </Stack>
  );
}
