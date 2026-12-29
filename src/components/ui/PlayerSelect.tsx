import { Selector } from "@astryxdesign/core/Selector";
import type { ClientId } from "@/datamodel";
import { formatPlayerLabel } from "@/lib/display/formatPlayerLabel";

interface PlayerOption {
  id: ClientId;
  number: number;
  name: string;
}

interface PlayerSelectProps {
  label: string;
  players: PlayerOption[];
  value: number | null;
  onChange: (value: number | null) => void;
  excludeNumber?: number | null;
  placeholder?: string;
}

export function PlayerSelect({
  label,
  players,
  value,
  onChange,
  excludeNumber = null,
  placeholder = "Select player",
}: PlayerSelectProps) {
  return (
    <Selector
      label={label}
      placeholder={placeholder}
      value={value?.toString() ?? ""}
      onChange={(v) => onChange(v ? Number(v) : null)}
      options={players
        .filter((p) => p.number !== excludeNumber)
        .map((p) => ({
          value: String(p.number),
          label: formatPlayerLabel(p.number, [p]),
        }))}
    />
  );
}
