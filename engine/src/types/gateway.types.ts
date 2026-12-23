export type GatewayDecision = "ALLOWED" | "BLOCKED" | "REDIRECT_BLOCKED";

export interface GatewayEvent {
  requestIndex: number | null;
  decision: GatewayDecision;
  backendStatusCode: number | null;
}

export interface GatewaySession {
  // Chỉ bật khi kế hoạch yêu cầu request tuần tự.
  nextIndex?: number;
  upstreamTimeout?: number;
  pending: Map<string, { requestIndex: number; method: string; path: string }>;
  events: GatewayEvent[];
}
