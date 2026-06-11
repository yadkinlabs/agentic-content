import { task } from "@trigger.dev/sdk/v3";
import { downloadFromR2, uploadToR2 } from "@/lib/r2";
import { computeClipDurations } from "@/lib/clip-durations";
import { prisma } from "@/lib/prisma";

const RUNWAY_API = "https://api.dev.runwayml.com/v1";
const RUNWAY_VERSION = "2024-11-06";
const POLL_INTERVAL_MS = 10_000;
const POLL_TIMEOUT_MS = 280_000;

async function runwayCreate(
  apiKey: string,
  dataUri: string,
  prompt: string,
  duration: number,
  ratio: "1280:720" | "720:1280"
): Promise<string> {
  const res = await fetch(`${RUNWAY_API}/image_to_video`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Runway-Version": RUNWAY_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model: "gen4.5", promptImage: dataUri, promptText: prompt, duration, ratio }),
  });
  if (!res.ok) throw new Error(`Runway create failed ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.id as string;
}

async function runwayPoll(apiKey: string, runwayJobId: string): Promise<string> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    const res = await fetch(`${RUNWAY_API}/tasks/${runwayJobId}`, {
      headers: { Authorization: `Bearer ${apiKey}`, "X-Runway-Version": RUNWAY_VERSION },
    });
    if (!res.ok) throw new Error(`Runway poll failed ${res.status}`);
    const data = await res.json();
    if (data.status === "SUCCEEDED") return data.output[0] as string;
    if (data.status === "FAILED") throw new Error(`Runway job failed: ${data.failure ?? "unknown"}`);
  }
  throw new Error("Runway job timed out");
}

interface AnimationInput {
  jobId: string;
  footage: {
    images: { r2Key: string; url: string; prompt: string }[];
  };
  script: {
    animation_prompts: string[];
    voiceover: string;
    duration_seconds: number;
  };
  ratio?: "1280:720" | "720:1280";
}

interface AnimationOutput {
  clips: { r2Key: string; url: string }[];
  clipDurations: number[];
}

export const animationSkill = task({
  id: "skill-animation",
  // Long timeout — Runway takes 30–90s per clip; we process in parallel but still need headroom
  maxDuration: 600,
  retry: { maxAttempts: 2 },

  run: async ({ jobId, footage, script, ratio = "1280:720" }: AnimationInput): Promise<AnimationOutput> => {
    const stepRecord = await prisma.jobStep.create({
      data: { jobId, step: "animation", status: "RUNNING", startedAt: new Date() },
    });

    const runwayApiKey = process.env.RUNWAY_API_KEY;
    if (!runwayApiKey) throw new Error("RUNWAY_API_KEY not set");

    const images = footage.images;
    const excerpts = script.animation_prompts;
    const voiceWordCount = script.voiceover.trim().split(/\s+/).length;

    const clipDurations = computeClipDurations(
      excerpts,
      voiceWordCount,
      images.length,
      5 // default 5s per clip
    ).map((d) => Math.max(2, Math.min(10, d))); // clamp to Runway [2, 10]

    // Load existing pending job IDs from DB in case this is a retry after a timeout
    const job = await prisma.job.findUnique({ where: { id: jobId } });
    const artifacts = (job?.artifacts ?? {}) as Record<string, unknown>;
    const pendingJobIds: (string | null)[] = Array.isArray(artifacts.runway_pending_job_ids)
      ? [...(artifacts.runway_pending_job_ids as (string | null)[])]
      : Array(images.length).fill(null);

    // Phase 1: submit all clips to Runway in parallel (or resume existing jobs)
    const runwayJobIds = await Promise.all(
      images.map(async (image, i) => {
        if (pendingJobIds[i]) return pendingJobIds[i] as string;

        const imgBuffer = await downloadFromR2(image.r2Key);
        const dataUri = `data:image/jpeg;base64,${imgBuffer.toString("base64")}`;
        const prompt = excerpts[i] ?? "Cinematic camera motion, smooth and natural";
        const jobId_runway = await runwayCreate(runwayApiKey, dataUri, prompt, clipDurations[i], ratio);

        // Persist immediately so a crash/timeout doesn't lose the job ID
        pendingJobIds[i] = jobId_runway;
        await prisma.job.update({
          where: { id: jobId },
          data: { artifacts: { ...(artifacts as object), runway_pending_job_ids: pendingJobIds } },
        });

        return jobId_runway;
      })
    );

    // Phase 2: poll all clips in parallel
    const clipUrls = await Promise.all(
      runwayJobIds.map((rjId) => runwayPoll(runwayApiKey, rjId))
    );

    // Phase 3: download and upload each clip to R2
    const clips = await Promise.all(
      clipUrls.map(async (videoUrl, i) => {
        const clipRes = await fetch(videoUrl, { signal: AbortSignal.timeout(120_000) });
        if (!clipRes.ok) throw new Error(`Failed to download Runway clip ${i}: ${clipRes.status}`);
        const buffer = Buffer.from(await clipRes.arrayBuffer());
        const r2Key = `jobs/${jobId}/animation/clip_${String(i).padStart(3, "0")}.mp4`;
        const url = await uploadToR2(r2Key, buffer, "video/mp4");

        // Clear the pending job ID now that it's safely in R2
        pendingJobIds[i] = null;

        return { r2Key, url };
      })
    );

    // Clear all pending IDs
    await prisma.job.update({
      where: { id: jobId },
      data: { artifacts: { ...(artifacts as object), runway_pending_job_ids: pendingJobIds } },
    });

    const output: AnimationOutput = { clips, clipDurations };
    await prisma.jobStep.update({
      where: { id: stepRecord.id },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
