import { NextRequest } from "next/server";

// Requests arrive from agentic-gateway, which sets this header after validating the agent.
// Direct callers (dev, tests) must also provide the internal key.
export function requireInternalAuth(req: NextRequest): string {
  const key = req.headers.get("x-internal-key");
  if (!key || key !== process.env.INTERNAL_API_KEY) {
    throw Object.assign(new Error("Unauthorized"), { status: 401 });
  }
  // Gateway sets this after validating the agent's API key
  return req.headers.get("x-gateway-agent-id") ?? "direct";
}
