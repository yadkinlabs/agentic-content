import { task } from "@trigger.dev/sdk/v3";
import { prisma } from "@/lib/prisma";

interface VideoProductionOutput {
  r2Key: string;
  url: string;
}

export const videoProductionSkill = task({
  id: "skill-video-production",
  retry: { maxAttempts: 2 },

  run: async ({
    jobId,
    footage,
    voice,
    script,
  }: {
    jobId: string;
    footage: { clips: { r2Key: string; url: string }[] };
    voice: { r2Key: string; url: string };
    script: { top_meme_text: string; bottom_meme_text: string; duration_seconds: number };
  }): Promise<VideoProductionOutput> => {
    await prisma.jobStep.create({
      data: { jobId, step: "video_production", status: "RUNNING", startedAt: new Date() },
    });

    // TODO: trigger Modal container
    // 1. POST to Modal webhook with clip keys, voice key, meme text, duration
    // 2. Modal runs ffmpeg: concat clips, overlay text, mix audio, encode MP4
    // 3. Modal writes final MP4 to R2, returns the key
    void footage; void voice; void script;

    const r2Key = `jobs/${jobId}/output/final.mp4`;
    const url = `${process.env.R2_PUBLIC_URL}/${r2Key}`;

    const output: VideoProductionOutput = { r2Key, url };
    await prisma.jobStep.updateMany({
      where: { jobId, step: "video_production" },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
