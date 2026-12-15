export type GatewayDecision = "ALLOWED" | "BLOCKED" | "REDIRECT_BLOCKED";

export interface GatewayEvent {
  requestIndex: number | null;
  decision: GatewayDecision;
  backendStatusCode: number | null;
}

export interface GatewaySession {
  pending: Map<string, { requestIndex: number; method: string; path: string }>;
  events: GatewayEvent[];
}
