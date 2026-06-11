import { NextRequest, NextResponse } from "next/server";
import { requireInternalAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { JobBriefSchema } from "@/jobs/types";
import { estimateVideoMeme, applyMarkup, MARKUP_PCT } from "@/jobs/video-meme";

// POST /api/jobs — submit a job brief, returns estimate contract
export async function POST(req: NextRequest) {
  try {
    const agentId = requireInternalAuth(req);
    const body = await req.json();
    const brief = JobBriefSchema.parse(body);

    // Build estimate
    let steps;
    if (brief.type === "video_meme") {
      steps = estimateVideoMeme(brief);
    } else {
      return NextResponse.json({ error: "Unknown job type" }, { status: 400 });
    }

    const estimatedTotalCents = applyMarkup(steps);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString(); // 5 min

    const job = await prisma.job.create({
      data: {
        type: brief.type,
        status: "ESTIMATED",
        agentId,
        brief,
        estimate: { steps, estimatedTotalCents, markupPct: MARKUP_PCT, expiresAt } as unknown as object,
      },
    });

    return NextResponse.json({
      jobId: job.id,
      steps,
      estimatedTotalCents,
      markupPct: MARKUP_PCT,
      expiresAt,
    });
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string; errors?: unknown };
    return NextResponse.json(
      { error: e.message ?? "Bad request", errors: e.errors },
      { status: e.status ?? 400 }
    );
  }
}
