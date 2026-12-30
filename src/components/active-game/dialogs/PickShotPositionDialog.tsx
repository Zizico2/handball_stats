import { ListSelectionModal } from "@/components/ui/ListSelectionModal";
import type { ShotPosition } from "@/datamodel";
import { shotPosition } from "@/datamodel";

interface PickShotPositionDialogProps {
  open: boolean;
  onPickShotPosition: (position: ShotPosition | null) => void;
}

export function PickShotPositionDialog({
  open,
  onPickShotPosition,
}: PickShotPositionDialogProps) {
  return (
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
  );
}
