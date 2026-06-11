import { task } from "@trigger.dev/sdk/v3";
import { uploadToR2 } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

interface AnimationOutput {
  clips: { r2Key: string; url: string }[];
}

export const animationSkill = task({
  id: "skill-animation",
  retry: { maxAttempts: 2 },

  run: async ({
    jobId,
    footage,
  }: {
    jobId: string;
    footage: { images: { r2Key: string; url: string; prompt: string }[] };
  }): Promise<AnimationOutput> => {
    await prisma.jobStep.create({
      data: { jobId, step: "animation", status: "RUNNING", startedAt: new Date() },
    });

    const clips: AnimationOutput["clips"] = [];

    for (const image of footage.images) {
      // TODO: Runway Gen-4 image-to-video
      // 1. POST to Runway /v1/image_to_video with image URL + motion prompt
      // 2. Poll until complete
      // 3. Download mp4, upload to R2
      void image;

      const r2Key = `jobs/${jobId}/animation/clip-${Date.now()}.mp4`;
      // placeholder — replace with actual Runway output
      clips.push({ r2Key, url: `${process.env.R2_PUBLIC_URL}/${r2Key}` });
    }

    const output: AnimationOutput = { clips };
    await prisma.jobStep.updateMany({
      where: { jobId, step: "animation" },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
