/**
 * Compute per-clip display durations proportional to script excerpt word counts.
 * These are the actual video display times — no Runway cap applied here.
 * Callers that submit to Runway must clamp to [2, 10] themselves.
 *
 * word_count / 2.5 wps = estimated total audio seconds.
 * Each clip gets a fraction proportional to its excerpt word count, minimum 2s.
 * defaultDuration is used as fallback when proportional calc cannot run.
 */
export function computeClipDurations(
  excerpts: string[],
  wordCount: number,
  footageCount: number,
  defaultDuration: number
): number[] {
  if (excerpts.length && wordCount && excerpts.length === footageCount) {
    const totalAudioSecs = wordCount / 2.5;
    const excerptWords = excerpts.map((e) => Math.max(1, e.trim().split(/\s+/).length));
    const totalWords = excerptWords.reduce((a, b) => a + b, 0);
    return excerptWords.map((w) =>
      Math.max(2, Math.round(totalAudioSecs * (w / totalWords)))
    );
  }
  return Array(footageCount).fill(defaultDuration);
}
