export type Status = "idle" | "working" | "waiting" | "ended";
export interface Account { id: string; name: string; config_dir: string; color: string }
export interface Agent {
  session_id: string; account_id: string | null; cwd: string | null;
  status: Status; tool: string | null; last_event: string; source: "hook" | "transcript";
}
export type ServerMsg =
  | { type: "snapshot"; accounts: Account[]; agents: Agent[] }
  | { type: "agent"; agent: Agent };
