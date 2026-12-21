import { execFile } from "node:child_process";
import { mkdtemp, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function tempDir(prefix = "cutflow-test-") {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

export async function makeFixtures(root) {
  const dir = path.join(root, "fixtures");
  await mkdir(dir, { recursive: true });
  const video = path.join(dir, "sample.mp4");
  const image = path.join(dir, "insert.png");
  const audio = path.join(dir, "tone.wav");
  await execFileAsync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
    "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=30:duration=4",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=4",
    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-shortest", video,
  ], { windowsHide: true });
  await execFileAsync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
    "-f", "lavfi", "-i", "color=c=0xE4572E:s=640x480:d=1",
    "-frames:v", "1", image,
  ], { windowsHide: true });
  await execFileAsync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y", "-nostdin",
    "-f", "lavfi", "-i", "sine=frequency=660:sample_rate=48000:duration=2",
    "-c:a", "pcm_s16le", audio,
  ], { windowsHide: true });
  return { dir, video, image, audio };
}

export async function waitForJob(host, jobId, timeoutMs = 90_000) {
  const started = Date.now();
  for (;;) {
    const job = host.exporter.get(jobId);
    if (["completed", "failed", "cancelled"].includes(job.status)) return job;
    if (Date.now() - started > timeoutMs) throw new Error(`Export timed out: ${JSON.stringify(job)}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
