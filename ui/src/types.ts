export type Status = "idle" | "working" | "waiting" | "ended";
export interface Account { id: string; name: string; config_dir: string; color: string }
export interface Agent {
  session_id: string; account_id: string | null; cwd: string | null;
  status: Status; tool: string | null; last_event: string; source: "hook" | "transcript"; title?: string | null;
}
export interface Window { used_percentage: number; resets_at?: number | null }
export interface Limits { five_hour?: Window | null; seven_day?: Window | null }
export interface Usage { limits: Record<string, Limits>; context: Record<string, number> }
export type ServerMsg =
  | { type: "snapshot"; accounts: Account[]; agents: Agent[]; usage?: Usage }
  | { type: "usage"; usage: Usage }
  | { type: "agent"; agent: Agent };
