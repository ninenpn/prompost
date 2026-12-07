import type { Task } from "./types.ts";
import { isStage } from "./workflow.ts";

// Chips besides the plain stages: the same "ต้องแก้" / "รอส่ง Drive" piles the editors see
// on their own screen, so the team can follow those clips too.
export const EXTRA_CHIPS = [
  { key: "_revise", label: "ต้องแก้" },
  { key: "_drive", label: "รอส่ง Drive" },
];

export function inStageChip(t: Pick<Task, "type" | "revisionCount" | "finalUrl">, key: string) {
  if (key === "_revise") return t.type === "edit" && (t.revisionCount ?? 0) > 0;
  if (key === "_drive") return t.type === "approved" && !t.finalUrl?.trim();
  // clips in a stage this screen doesn't know (old/custom names) count as "อื่นๆ", never vanish
  if (key === "other") return t.type === "other" || !isStage(t.type);
  return t.type === key;
}
