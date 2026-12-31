import { List, ListItem } from "@astryxdesign/core/List";
import { Text } from "@astryxdesign/core/Text";
import { TextArea } from "@astryxdesign/core/TextArea";
import { useState } from "react";
import { Action } from "@/components/ui/Court";
import { FullscreenModal } from "@/components/ui/FullscreenModal";
import type { TeamPlayer } from "@/datamodel";
import {
  parseRosterText,
  type RosterEntry,
} from "@/lib/roster/parseRosterText";

export function PasteRosterDialog({
  players,
  onAdd,
  onClose,
}: {
  players: TeamPlayer[];
  onAdd: (entries: RosterEntry[]) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const rows = parseRosterText(text, new Set(players.map((p) => p.number)));
  const valid = rows.flatMap((row) => (row.player ? [row.player] : []));
  const skipped = rows.length - valid.length;
  async function save() {
    if (!valid.length || saving) return;
    setSaving(true);
    try {
      await onAdd(valid);
      onClose();
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }
  return (
    <FullscreenModal
      isOpen
      title="Paste roster"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <TextArea
        label="One player per line"
        description="Paste names and shirt numbers in either order."
        placeholder={"7 Alex\nBlake #12"}
        rows={5}
        value={text}
        isReadOnly={saving}
        onChange={(value) => {
          setText(value);
          setFailed(false);
        }}
      />
      {failed && (
        <p role="alert">Import failed. Check the preview and try again.</p>
      )}
      {skipped > 0 && (
        <p role="status">
          {skipped} {skipped === 1 ? "row" : "rows"} will be skipped. Edit the
          text above to fix them.
        </p>
      )}
      <Action
        variant="primary"
        isDisabled={saving || !valid.length}
        onClick={() => void save()}
      >{`Import ${valid.length} ${valid.length === 1 ? "player" : "players"}`}</Action>
      <List>
        {rows
          .toSorted((a, b) => Number(!!b.error) - Number(!!a.error))
          .map((row) => (
            <ListItem
              key={row.index}
              label={
                <Text>
                  {row.player
                    ? `#${row.player.number} ${row.player.name}`
                    : row.line}
                </Text>
              }
              description={
                row.error ? `Line ${row.index} · ${row.error}` : "Ready"
              }
            />
          ))}
      </List>
    </FullscreenModal>
  );
}
