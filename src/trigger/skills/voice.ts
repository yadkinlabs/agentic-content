import { task } from "@trigger.dev/sdk/v3";
import { uploadToR2 } from "@/lib/r2";
import { prisma } from "@/lib/prisma";

interface VoiceOutput {
  r2Key: string;
  url: string;
  durationSeconds?: number;
}

export const voiceSkill = task({
  id: "skill-voice",
  retry: { maxAttempts: 2 },

  run: async ({
    jobId,
    script,
  }: {
    jobId: string;
    script: { voiceover: string; voice_id?: string };
  }): Promise<VoiceOutput> => {
    await prisma.jobStep.create({
      data: { jobId, step: "voice", status: "RUNNING", startedAt: new Date() },
    });

    const voiceId = script.voice_id ?? "21m00Tcm4TlvDq8ikWAM"; // ElevenLabs default

    // TODO: replace with ElevenLabs SDK call
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: "POST",
      headers: {
        "xi-api-key": process.env.ELEVENLABS_API_KEY!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: script.voiceover,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    });

    if (!res.ok) throw new Error(`ElevenLabs error: ${res.status}`);

    const audioBuffer = Buffer.from(await res.arrayBuffer());
    const r2Key = `jobs/${jobId}/voice/voiceover.mp3`;
    const url = await uploadToR2(r2Key, audioBuffer, "audio/mpeg");

    const output: VoiceOutput = { r2Key, url };
    await prisma.jobStep.updateMany({
      where: { jobId, step: "voice" },
      data: { status: "COMPLETE", output: output as object, completedAt: new Date() },
    });

    return output;
  },
});
