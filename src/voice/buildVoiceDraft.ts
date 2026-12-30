import z from "zod";
import {
  clientIdSchema,
  type PlayerEventDraft,
  playerEventDraftSchema,
  playerSchema,
  shotAimSchema,
  shotDirectionSchema,
  shotPosition,
  teamPlayerSchema,
} from "@/datamodel";
import {
  formatDisqualifiedPlayerMessage,
  getDisqualifiedDraftParticipant,
} from "@/lib/disqualifiedPlayers";

export const voiceMatchContextSchema = z
  .object({
    players: z
      .array(teamPlayerSchema.pick({ number: true, name: true }))
      .refine(
        (players) =>
          new Set(players.map((player) => player.number)).size ===
          players.length,
        "Player numbers must be unique",
      ),
    activePlayerNumbers: z.array(playerSchema).readonly().optional(),
    disqualifiedPlayerNumbers: z.array(playerSchema).readonly().optional(),
    activeSuspensions: z
      .array(
        z.object({
          id: clientIdSchema,
          offender: playerSchema,
          servedBy: playerSchema,
        }),
      )
      .optional(),
  })
  .refine(({ players, activePlayerNumbers = [] }) => {
    const roster = new Set(players.map((p) => p.number));
    return (
      new Set(activePlayerNumbers).size === activePlayerNumbers.length &&
      activePlayerNumbers.every((n) => roster.has(n))
    );
  }, "Active players must be distinct roster members")
  .refine(
    ({ activeSuspensions = [] }) =>
      new Set(activeSuspensions.map((s) => s.id)).size ===
      activeSuspensions.length,
    "Suspension IDs must be unique",
  )
  .refine(
    ({ disqualifiedPlayerNumbers = [] }) =>
      new Set(disqualifiedPlayerNumbers).size ===
      disqualifiedPlayerNumbers.length,
    "Disqualified players must be distinct",
  );
export type VoiceMatchContext = z.infer<typeof voiceMatchContextSchema>;

const matchFailureSchema = z.object({
  ok: z.literal(false),
  reason: z.string().trim().min(1),
});
type MatchFailure = z.infer<typeof matchFailureSchema>;
export const transcriptMatchSchema = z.discriminatedUnion("ok", [
  matchFailureSchema,
  z.object({
    ok: z.literal(true),
    draft: playerEventDraftSchema,

    notes: z.array(z.string()),
  }),
]);
export type TranscriptMatch = z.infer<typeof transcriptMatchSchema>;

const draftSchemas = new Map(
  playerEventDraftSchema.options.map(
    (schema) => [schema.shape.eventType.value, schema] as const,
  ),
);
const nullableInteger = z.int().nullable();

export const voiceExtractionSchema = z.strictObject({
  understood: z.boolean(),
  reason: z.string(),
  eventType: z.enum([...draftSchemas.keys()]).nullable(),
  player: nullableInteger,
  playerIn: nullableInteger,
  servedBy: nullableInteger,
  goal: z.boolean().nullable(),
  position: shotPosition.nullable(),
  direction: shotDirectionSchema.nullable(),
  aim: shotAimSchema.nullable(),
  notes: z.array(z.string()),
});

export type VoiceExtraction = z.infer<typeof voiceExtractionSchema>;

function cleanNotes(notes: string[]): string[] {
  const cleaned: string[] = [];
  for (const note of notes) {
    const text = note.trim().slice(0, 160);
    if (!text || cleaned.includes(text)) continue;
    cleaned.push(text);
    if (cleaned.length === 4) break;
  }
  return cleaned;
}

function rosterMiss(
  number: number,
  context: VoiceMatchContext,
  role: string,
): MatchFailure | null {
  if (context.players.some((player) => player.number === number)) {
    return null;
  }
  return { ok: false, reason: `${role} #${number} is not on the roster` };
}

// Recheck at confirmation because the roster or lineup can change during review.
export function validateDraftAgainstMatch(
  draft: PlayerEventDraft,
  context: VoiceMatchContext,
): MatchFailure | null {
  const missing = rosterMiss(draft.player, context, "Player");
  if (missing) return missing;
  if (context.disqualifiedPlayerNumbers?.length) {
    const disqualifiedPlayer = getDisqualifiedDraftParticipant(
      draft,
      new Set(context.disqualifiedPlayerNumbers),
    );
    if (disqualifiedPlayer !== null) {
      return {
        ok: false,
        reason: formatDisqualifiedPlayerMessage(disqualifiedPlayer),
      };
    }
  }
  if (draft.eventType === "substitution") {
    if (draft.event.playerIn === draft.player) {
      return { ok: false, reason: "Say who comes in for whom" };
    }
    const incoming = rosterMiss(draft.event.playerIn, context, "Player");
    if (incoming) return incoming;
    const active = context.activePlayerNumbers;
    if (
      active &&
      (!active.includes(draft.player) || active.includes(draft.event.playerIn))
    ) {
      return {
        ok: false,
        reason:
          "The outgoing player must be on court and the incoming player on the bench",
      };
    }
  }
  if (draft.eventType === "twoMinuteSuspension") {
    const { servedBy } = draft.event;
    const missingServer = rosterMiss(servedBy, context, "Server");
    if (missingServer) return missingServer;
    if (
      context.activePlayerNumbers &&
      !context.activePlayerNumbers.includes(servedBy)
    ) {
      return {
        ok: false,
        reason: "Name an on-court player to serve the suspension",
      };
    }
  }
  if (
    draft.eventType === "twoMinuteSuspensionEnded" &&
    !context.activeSuspensions?.some(
      (item) =>
        item.id === draft.event.suspensionId && item.offender === draft.player,
    )
  ) {
    return { ok: false, reason: "That suspension is no longer active" };
  }
  return null;
}

type WithoutGroup<T> = T extends unknown ? Omit<T, "eventGroup"> : never;

type DraftResult =
  | { ok: true; draft: WithoutGroup<PlayerEventDraft>; warnings?: string[] }
  | MatchFailure;

function shotDraft(extraction: VoiceExtraction, player: number): DraftResult {
  const direction =
    extraction.direction ?? (extraction.goal ? "OnTarget" : null);
  if (!direction) {
    return {
      ok: false,
      reason:
        "Say whether the shot was scored, saved, missed, blocked or hit the post",
    };
  }
  // An explicit direction is a result. Only credit a goal when stated.
  const goal = extraction.goal ?? false;

  const aim = direction === "OnTarget" ? extraction.aim : null;
  return {
    ok: true,
    draft: {
      eventType: "shot",
      player,
      event: {
        goal,
        position: extraction.position ?? "other",
        direction,
        ...(aim ? { aim } : {}),
      },
    },
    warnings: [
      ...(extraction.position == null ? ["Position was not said"] : []),
      ...(extraction.aim && !aim
        ? ["Aim ignored for a shot that was not on target"]
        : []),
    ],
  };
}

function endSuspensionDraft(
  player: number,
  context: VoiceMatchContext,
): DraftResult {
  const list = context.activeSuspensions ?? [];
  const matches = list.filter(
    (item) => item.offender === player || item.servedBy === player,
  );
  if (matches.length !== 1) {
    return {
      ok: false,
      reason: matches.length
        ? `More than one active suspension involves #${player}`
        : `No active suspension for #${player}`,
    };
  }
  const [suspension] = matches;
  return {
    ok: true,
    draft: {
      eventType: "twoMinuteSuspensionEnded",
      player: suspension.offender,
      event: { suspensionId: suspension.id },
    },
  };
}

function buildDraft(
  extraction: VoiceExtraction,
  context: VoiceMatchContext,
): DraftResult {
  if (
    !extraction.understood ||
    extraction.eventType == null ||
    extraction.player == null
  ) {
    const reason = extraction.reason.trim().slice(0, 200);
    return {
      ok: false,
      reason: reason || "No matching event in that phrase",
    };
  }

  const { eventType, player, playerIn, servedBy } = extraction;
  const hasShotFields = [
    extraction.goal,
    extraction.position,
    extraction.direction,
    extraction.aim,
  ].some((value) => value !== null);
  if (
    (eventType !== "shot" && hasShotFields) ||
    (eventType !== "substitution" && playerIn !== null) ||
    (eventType !== "twoMinuteSuspension" && servedBy !== null)
  ) {
    return { ok: false, reason: "Say one event and only its participants" };
  }
  switch (eventType) {
    case "shot":
      return shotDraft(extraction, player);
    case "substitution":
      if (playerIn == null)
        return { ok: false, reason: "Which player came on?" };
      return {
        ok: true,
        draft: {
          eventType,
          player,
          event: { playerIn },
        },
      };
    case "twoMinuteSuspension":
      return {
        ok: true,
        draft: {
          eventType,
          player,
          event: { servedBy: servedBy ?? player },
        },
      };
    case "twoMinuteSuspensionEnded":
      return endSuspensionDraft(player, context);
    default:
      return { ok: true, draft: { eventType, player } };
  }
}

export function voiceDraftFromExtraction(
  raw: unknown,
  context: VoiceMatchContext,
): TranscriptMatch {
  // Malformed matcher output is an integration error. A valid but unclear
  // command returns a normal unsuccessful match from buildDraft.
  const extraction = voiceExtractionSchema.parse(raw);
  const result = buildDraft(extraction, context);
  if (!result.ok) return result;
  const { draft: candidate, warnings = [] } = result;
  const schema = draftSchemas.get(candidate.eventType);
  const validated = schema?.safeParse({
    eventGroup: schema.shape.eventGroup.value,
    ...candidate,
  });
  if (validated && !validated.success)
    return { ok: false, reason: validated.error.issues[0].message };
  if (!validated)
    return { ok: false, reason: "That phrase does not fit a match event" };
  const draft = validated.data;
  const invalid = validateDraftAgainstMatch(draft, context);
  if (invalid) return invalid;
  const active = context.activePlayerNumbers;
  if (
    draft.eventType !== "twoMinuteSuspensionEnded" &&
    active &&
    !active.includes(draft.player)
  ) {
    warnings.unshift(`#${draft.player} is not currently on court`);
  }
  return {
    ok: true,
    draft,
    notes: cleanNotes([...warnings, ...extraction.notes]),
  };
}
