import { task } from "@trigger.dev/sdk/v3";
import { spawn } from "child_process";
import { mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import ffmpegPath from "ffmpeg-static";
import { downloadFromR2, uploadToR2 } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

interface VideoProductionInput {
  jobId: string;
  footage: {
    clips: { r2Key: string; url: string }[];
    clipDurations: number[];
  };
  voice: { r2Key: string; url: string };
  script: {
    top_meme_text: string;
    bottom_meme_text: string;
    duration_seconds: number;
  };
}

interface VideoProductionOutput {
  r2Key: string;
  url: string;
  sizeBytes: number;
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const bin = ffmpegPath ?? "ffmpeg";
    const proc = spawn(bin, args, { stdio: "pipe" });
    const stderr: Buffer[] = [];
    proc.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    proc.on("close", (code) => {
      if (code === 0) return resolve();
      reject(new Error(`ffmpeg exited ${code}:\n${Buffer.concat(stderr).toString().slice(-2000)}`));
    });
  });
}

async function ffprobeAudioDuration(path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const bin = ffmpegPath?.replace("ffmpeg", "ffprobe") ?? "ffprobe";
    const proc = spawn(bin, ["-v", "quiet", "-print_format", "json", "-show_format", path], { stdio: "pipe" });
    const stdout: Buffer[] = [];
    proc.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    proc.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffprobe failed: ${code}`));
      const data = JSON.parse(Buffer.concat(stdout).toString());
      resolve(parseFloat(data.format.duration));
    });
  });
}

export const videoProductionSkill = task({
  id: "skill-video-production",
  maxDuration: 300,
  retry: { maxAttempts: 2 },

  run: async ({ jobId, footage, voice, script }: VideoProductionInput): Promise<VideoProductionOutput> => {
    const stepRecord = await prisma.jobStep.create({
      data: { jobId, step: "video_production", status: "RUNNING", startedAt: new Date() },
    });

    const tmpDir = await mkdtemp(join(tmpdir(), `job-${jobId}-`));

    try {
      // Download clips from R2
      const clipPaths: string[] = await Promise.all(
        footage.clips.map(async (clip, i) => {
          const buf = await downloadFromR2(clip.r2Key);
          const p = join(tmpDir, `clip_${String(i).padStart(3, "0")}.mp4`);
          await writeFile(p, buf);
          return p;
        })
      );

      // Download voice from R2
      const voicePath = join(tmpDir, "voice.mp3");
      await writeFile(voicePath, await downloadFromR2(voice.r2Key));

      const audioDuration = await ffprobeAudioDuration(voicePath);

      // Concat clips
      const concatFile = join(tmpDir, "concat.txt");
      await writeFile(concatFile, clipPaths.map((p) => `file '${p}'`).join("\n"));
      const silentPath = join(tmpDir, "silent.mp4");
      await ffmpeg(["-y", "-f", "concat", "-safe", "0", "-i", concatFile, "-c", "copy", silentPath]);

      // Mix audio — trim to audio duration
      const mixedPath = join(tmpDir, "mixed.mp4");
      await ffmpeg([
        "-y",
        "-i", silentPath,
        "-i", voicePath,
        "-c:v", "copy",
        "-c:a", "aac", "-b:a", "192k",
        "-t", `${audioDuration.toFixed(3)}`,
        mixedPath,
      ]);

      // Overlay meme text (top + bottom)
      const finalPath = join(tmpDir, "final.mp4");
      const textStyle = "fontsize=72:fontcolor=white:borderw=4:bordercolor=black:font=Arial";
      const topText = script.top_meme_text.replace(/'/g, "\\'");
      const bottomText = script.bottom_meme_text.replace(/'/g, "\\'");
      const drawtext =
        `drawtext=text='${topText}':${textStyle}:x=(w-text_w)/2:y=40,` +
        `drawtext=text='${bottomText}':${textStyle}:x=(w-text_w)/2:y=h-text_h-40`;

      await ffmpeg([
        "-y",
        "-i", mixedPath,
        "-vf", drawtext,
        "-c:v", "libx264", "-crf", "23", "-preset", "fast",
        "-c:a", "copy",
        finalPath,
      ]);

      // Upload to R2
      const { createReadStream } = await import("fs");
      const { stat } = await import("fs/promises");
      const fileSize = (await stat(finalPath)).size;
      const { readFile } = await import("fs/promises");
      const finalBuffer = await readFile(finalPath);

      const r2Key = `jobs/${jobId}/output/final.mp4`;
      const url = await uploadToR2(r2Key, finalBuffer, "video/mp4");

      const output: VideoProductionOutput = { r2Key, url, sizeBytes: fileSize };
      await prisma.jobStep.update({
        where: { id: stepRecord.id },
        data: { status: "COMPLETE", output: output as unknown as object, completedAt: new Date() },
      });

      return output;
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  },
});
