import type {
  PlayerEventType,
  ShotAim,
  ShotOutcome,
  ShotSituation,
  ShotZone,
} from "@/datamodel";

export const eventLabels: Record<PlayerEventType, string> = {
  shot: "Shot",
  provoked7meter: "Provoked 7meter",
  provoked2min: "Provoked 2min",
  travelling: "Travelling",
  dribbleFault: "Dribble Fault",
  offensiveFoul: "Offensive Foul",
  lostBall: "Lost Ball",
  interception: "Interception",
  sevenMeterConceded: "7 Meter Conceded",
  oneOnOneLost: "1-on-1 Lost",
  blockedShot: "Blocked Shot",
  offensiveFoulDrawn: "Offensive Foul Drawn",
  redCard: "Red Card",
  yellowCard: "Yellow Card",
  twoMinuteSuspension: "2 Minute Suspension",
  twoMinuteSuspensionEnded: "End 2 Minute Suspension",
  substitution: "Substitution",
};

export const SHOT_OUTCOME_LABELS: Record<ShotOutcome, string> = {
  goal: "Goal",
  saved: "Saved",
  missed: "Missed",
  blocked: "Blocked",
  post: "Post",
};

export const SHOT_SITUATION_LABELS: Record<ShotSituation, string> = {
  openPlay: "Open play",
  fastBreak: "Fast break",
  sevenMeter: "7m throw",
  freeThrow: "Free throw",
  throwIn: "Throw-in",
  emptyNet: "Empty net",
};

export const SHOT_ZONE_LABELS: Record<ShotZone, string> = {
  "9m": "9m",
  "6m": "6m",
  penetration: "Penetration",
  leftWing: "Left wing",
  rightWing: "Right wing",
  pivot: "Pivot",
  unknown: "Unknown",
};

export const SHOT_AIM_LABELS: Record<ShotAim, string> = {
  TopLeft: "Top left",
  TopCenter: "Top center",
  TopRight: "Top right",
  MiddleLeft: "Middle left",
  MiddleCenter: "Middle center",
  MiddleRight: "Middle right",
  BottomLeft: "Bottom left",
  BottomCenter: "Bottom center",
  BottomRight: "Bottom right",
};
