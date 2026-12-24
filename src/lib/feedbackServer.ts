// SERVER-ONLY helpers for event evaluation forms.
import { workspaceDb, PROMPOST_WORKSPACE_ID } from "@/lib/supabase/workspaceDb";

export const FEEDBACK_WORKSPACE_ID = PROMPOST_WORKSPACE_ID;

// open unless someone closed it
export async function isEventOpen(event: string): Promise<boolean> {
  const { data } = await workspaceDb(FEEDBACK_WORKSPACE_ID).from("event_forms").select("is_open").eq("event", event).maybeSingle();
  return data ? Boolean(data.is_open) : true;
}
