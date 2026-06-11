import { NextRequest, NextResponse } from "next/server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";

function buildMcpServer() {
  const server = new McpServer({ name: "agentic-content", version: "0.1.0" });

  server.tool(
    "create_video_meme",
    "Generate a short video meme. Returns a cost estimate. Call authorize_job to start production.",
    {
      concept: z.string().describe("The meme concept or idea"),
      style: z.string().optional().describe("Visual style (e.g. corporate_satire, retro, minimal)"),
      voice_id: z.string().optional().describe("ElevenLabs voice ID for voiceover"),
      duration_seconds: z.number().int().min(3).max(30).optional().default(8),
    },
    async ({ concept, style, voice_id, duration_seconds }) => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-internal-key": process.env.INTERNAL_API_KEY! },
        body: JSON.stringify({ type: "video_meme", concept, style, voice_id, duration_seconds }),
      });
      return { content: [{ type: "text" as const, text: JSON.stringify(await res.json(), null, 2) }] };
    }
  );

  server.tool(
    "authorize_job",
    "Accept a cost estimate and start production. No redo, no refund once authorized.",
    { job_id: z.string() },
    async ({ job_id }) => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/jobs/${job_id}/authorize`, {
        method: "POST",
        headers: { "x-internal-key": process.env.INTERNAL_API_KEY! },
      });
      return { content: [{ type: "text" as const, text: JSON.stringify(await res.json(), null, 2) }] };
    }
  );

  server.tool(
    "get_job_status",
    "Check the status and artifacts of a submitted job.",
    { job_id: z.string() },
    async ({ job_id }) => {
      const res = await fetch(`${process.env.NEXT_PUBLIC_APP_URL}/api/jobs/${job_id}`, {
        headers: { "x-internal-key": process.env.INTERNAL_API_KEY! },
      });
      return { content: [{ type: "text" as const, text: JSON.stringify(await res.json(), null, 2) }] };
    }
  );

  return server;
}

async function handle(req: NextRequest): Promise<NextResponse> {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = buildMcpServer();
  await server.connect(transport);

  const body = req.method === "POST" ? await req.json() : undefined;
  return new Promise((resolve) => {
    transport.handleRequest(req as unknown as Parameters<typeof transport.handleRequest>[0], {} as Parameters<typeof transport.handleRequest>[1], body)
      .then(() => resolve(NextResponse.json({ ok: true })))
      .catch((err: Error) => resolve(NextResponse.json({ error: err.message }, { status: 500 })));
  });
}

export async function POST(req: NextRequest) { return handle(req); }
export async function GET(req: NextRequest) { return handle(req); }
