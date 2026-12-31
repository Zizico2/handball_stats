import { Selector } from "@astryxdesign/core/Selector";
import { type ClientId, clientIdSchema } from "@/datamodel";
import { formatPlayerLabelById } from "@/lib/display/formatPlayerLabel";

interface PlayerOption {
  id: ClientId;
  number: number;
  name: string;
}

interface PlayerSelectProps {
  label: string;
  players: PlayerOption[];
  value: ClientId | null;
  onChange: (value: ClientId | null) => void;
  excludePlayerId?: ClientId | null;
  placeholder?: string;
}

export function PlayerSelect({
  label,
  players,
  value,
  onChange,
  excludePlayerId = null,
  placeholder = "Select player",
}: PlayerSelectProps) {
  return (
    <Selector
      label={label}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(v) => onChange(v ? clientIdSchema.parse(v) : null)}
      options={players
        .filter((p) => p.id !== excludePlayerId)
        .sort((a, b) => a.number - b.number)
        .map((p) => ({
          value: p.id,
          label: formatPlayerLabelById(p.id, [p]),
        }))}
    />
  );
}
