import { CLIP_DECODE_ORDER, CLIPS, MP4BOX_WORKER_URL } from '../data/tourData';
import { buildValidFrameIndices, supportsVideoDecode } from '../utils/tourMath';

export interface DecodedClip {
  index: number;
  frames: Blob[];
}

export type ClipStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ClipStateSnapshot {
  status: ClipStatus;
  progress: number; // 0..1
}

const WORKER_SOURCE = `
importScripts('${MP4BOX_WORKER_URL}');

function getAvcCDescription(mp4boxfile, trackId) {
  const trak = mp4boxfile.getTrackById(trackId);
  if (!trak || !trak.mdia || !trak.mdia.minf || !trak.mdia.minf.stbl || !trak.mdia.minf.stbl.stsd) {
    return undefined;
  }
  for (const entry of trak.mdia.minf.stbl.stsd.entries) {
    const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
    if (box) {
      const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
      box.write(stream);
      return new Uint8Array(stream.buffer, 8);
    }
  }
  return undefined;
}

let cachedCanvas = null;
let cachedCtx = null;
let cachedW = 0;
let cachedH = 0;

self.onmessage = async (ev) => {
  const { clipIndex, url, width, height, skipFrames } = ev.data;
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error('HTTP ' + res.status);

    const contentLength = Number(res.headers.get('content-length') || 0);
    const reader = res.body ? res.body.getReader() : null;
    let buf;

    if (reader && contentLength > 0) {
      const chunks = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.byteLength;
        self.postMessage({ type: 'progress', clipIndex, progress: Math.min(0.45, (received / contentLength) * 0.45) });
      }
      const merged = new Uint8Array(received);
      let off = 0;
      for (const c of chunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      buf = merged.buffer;
    } else {
      buf = await res.arrayBuffer();
      self.postMessage({ type: 'progress', clipIndex, progress: 0.45 });
    }

    const mp4 = MP4Box.createFile();
    let decoder = null;
    let totalSamples = 0;
    let decodedCount = 0;
    const pendingBlobs = [];
    if (!cachedCanvas || cachedW !== width || cachedH !== height) {
      cachedCanvas = new OffscreenCanvas(width, height);
      cachedCtx = cachedCanvas.getContext('2d', { alpha: false });
      cachedW = width;
      cachedH = height;
    }
    const canvas = cachedCanvas;
    const ctx = cachedCtx;
    const encodeQueue = [];
    let decodeError = null;
    let readyResolve;
    let readyReject;

    const infoPromise = new Promise((resolve, reject) => {
      readyResolve = resolve;
      readyReject = reject;
    });

    mp4.onError = (e) => readyReject(new Error(String(e)));
    mp4.onReady = async (info) => {
      try {
        const track = info.videoTracks && info.videoTracks[0];
        if (!track) {
          readyReject(new Error('No video track'));
          return;
        }
        totalSamples = track.nb_samples || 130;
        const description = getAvcCDescription(mp4, track.id);
        const config = {
          codec: track.codec,
          codedWidth: track.video.width,
          codedHeight: track.video.height,
          description,
        };
        if (typeof VideoDecoder.isConfigSupported === 'function') {
          const support = await VideoDecoder.isConfigSupported(config);
          if (!support || !support.supported) {
            readyReject(new Error('Unsupported codec: ' + track.codec));
            return;
          }
        }
        decoder = new VideoDecoder({
          output: (frame) => {
            const ts = frame.timestamp;
            try {
              ctx.drawImage(frame, 0, 0, width, height);
            } finally {
              frame.close();
            }
            const p = canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 }).then((blob) => {
              pendingBlobs.push({ ts, blob });
              decodedCount++;
              if (decodedCount % 4 === 0 || decodedCount >= totalSamples) {
                self.postMessage({
                  type: 'progress',
                  clipIndex,
                  progress: Math.min(0.99, 0.45 + (decodedCount / totalSamples) * 0.54),
                });
              }
            });
            encodeQueue.push(p);
          },
          error: (err) => {
            decodeError = err;
          },
        });
        decoder.configure(config);
        mp4.setExtractionOptions(track.id, null, { nbSamples: 2000 });
        mp4.start();
        readyResolve();
      } catch (err) {
        readyReject(err);
      }
    };

    let samplePromiseResolve;
    const samplesDone = new Promise((resolve) => {
      samplePromiseResolve = resolve;
    });
    let extractedCount = 0;

    mp4.onSamples = (_id, _user, samples) => {
      if (!decoder || decodeError) {
        samplePromiseResolve();
        return;
      }
      for (const sample of samples) {
        const chunk = new EncodedVideoChunk({
          type: sample.is_sync ? 'key' : 'delta',
          timestamp: (sample.cts * 1000000) / sample.timescale,
          duration: (sample.duration * 1000000) / sample.timescale,
          data: sample.data,
        });
        decoder.decode(chunk);
        extractedCount++;
      }
      if (extractedCount >= totalSamples) {
        samplePromiseResolve();
      }
    };

    buf.fileStart = 0;
    mp4.appendBuffer(buf);
    mp4.flush();

    await infoPromise;
    await Promise.race([
      samplesDone,
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
    if (decoder && !decodeError) {
      await decoder.flush();
      decoder.close();
    }
    if (decodeError) throw decodeError;
    await Promise.all(encodeQueue);
    if (pendingBlobs.length < 2) {
      throw new Error('No decoded frames');
    }

    pendingBlobs.sort((a, b) => a.ts - b.ts);
    const skipSet = new Set(skipFrames || []);
    const frames = [];
    for (let i = 0; i < pendingBlobs.length; i++) {
      if (!skipSet.has(i)) frames.push(pendingBlobs[i].blob);
    }

    self.postMessage({ type: 'done', clipIndex, frames });
  } catch (err) {
    self.postMessage({ type: 'error', clipIndex, error: String(err && err.message ? err.message : err) });
  }
};
`;

interface BitmapEntry {
  key: string;
  clipIndex: number;
  frameIndex: number;
  bitmap: ImageBitmap;
  lastUsed: number;
}

export class ClipManager {
  readonly enabled: boolean;
  private readonly frameWidth: number;
  private readonly frameHeight: number;
  private workerBlobUrl: string | null = null;
  private idleWorkers: Worker[] = [];
  private allWorkers = new Set<Worker>();
  private activeWorkers = 0;
  private maxWorkers = 2;
  private queue: number[] = [...CLIP_DECODE_ORDER];
  private status = new Map<number, ClipStateSnapshot>();
  private clips = new Map<number, DecodedClip>();
  private bitmaps = new Map<string, BitmapEntry>();
  private loadingBitmaps = new Set<string>();
  private tickCounter = 0;
  private onProgress: ((clipIndex: number, snap: ClipStateSnapshot) => void) | null = null;
  private disposed = false;

  constructor(isSmallScreen: boolean, onProgress?: (clipIndex: number, snap: ClipStateSnapshot) => void) {
    this.enabled = supportsVideoDecode();
    this.frameWidth = isSmallScreen ? 960 : 1280;
    this.frameHeight = isSmallScreen ? 540 : 720;
    this.onProgress = onProgress ?? null;

    for (const c of CLIPS) {
      this.status.set(c.index, { status: 'idle', progress: 0 });
    }
  }

  start(): void {
    if (!this.enabled || this.disposed) return;
    if (!this.workerBlobUrl) {
      const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
      this.workerBlobUrl = URL.createObjectURL(blob);
    }
    this.pumpQueue();
  }

  prioritize(clipIndex: number): void {
    if (!this.enabled || this.disposed) return;
    const snap = this.status.get(clipIndex);
    if (!snap || snap.status === 'ready' || snap.status === 'loading' || snap.status === 'error') {
      return;
    }
    this.queue = [clipIndex, ...this.queue.filter((i) => i !== clipIndex)];
    if (!this.workerBlobUrl) {
      const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
      this.workerBlobUrl = URL.createObjectURL(blob);
    }
    // Allow one urgent priority worker so an actively clicked destination never starves behind background preloads
    if (this.activeWorkers < this.maxWorkers + 1) {
      const def = CLIPS[clipIndex];
      if (def) {
        this.queue = this.queue.filter((i) => i !== clipIndex);
        this.spawnWorker(def.index, def.url, def.skipFrames);
        return;
      }
    }
    this.pumpQueue();
  }

  getStatus(clipIndex: number): ClipStateSnapshot {
    return this.status.get(clipIndex) ?? { status: 'idle', progress: 0 };
  }

  isReady(clipIndex: number): boolean {
    return this.clips.has(clipIndex);
  }

  getFrameCount(clipIndex: number): number {
    const clip = this.clips.get(clipIndex);
    if (clip) return clip.frames.length;
    const def = CLIPS[clipIndex];
    return def ? buildValidFrameIndices(130, def.skipFrames).length : 125;
  }

  /**
   * Returns cached ImageBitmap if ready and triggers decode-ahead for 7 frames in direction of travel.
   */
  getBitmap(clipIndex: number, frameIndex: number, direction: number): ImageBitmap | null {
    const clip = this.clips.get(clipIndex);
    if (!clip || clip.frames.length === 0) return null;

    const maxIdx = clip.frames.length - 1;
    const idx = Math.max(0, Math.min(maxIdx, frameIndex));
    const step = direction < 0 ? -1 : 1;

    // Prefetch current + next neighbor + 7 frames ahead in travel direction
    this.requestBitmap(clipIndex, idx);
    this.requestBitmap(clipIndex, Math.max(0, Math.min(maxIdx, idx + 1)));
    this.requestBitmap(clipIndex, Math.max(0, Math.min(maxIdx, idx - 1)));
    for (let k = 1; k <= 7; k++) {
      this.requestBitmap(clipIndex, Math.max(0, Math.min(maxIdx, idx + step * k)));
    }

    const key = `${clipIndex}:${idx}`;
    const entry = this.bitmaps.get(key);
    if (entry) {
      entry.lastUsed = ++this.tickCounter;
      return entry.bitmap;
    }
    return null;
  }

  getNearestBitmap(clipIndex: number, frameIndex: number): ImageBitmap | null {
    const clip = this.clips.get(clipIndex);
    if (!clip || clip.frames.length === 0) return null;
    const exact = this.bitmaps.get(`${clipIndex}:${frameIndex}`);
    if (exact) {
      exact.lastUsed = ++this.tickCounter;
      return exact.bitmap;
    }
    let best: BitmapEntry | null = null;
    let bestDist = Infinity;
    for (const entry of this.bitmaps.values()) {
      if (entry.clipIndex !== clipIndex) continue;
      const d = Math.abs(entry.frameIndex - frameIndex);
      if (d < bestDist) {
        bestDist = d;
        best = entry;
      }
    }
    if (best) best.lastUsed = ++this.tickCounter;
    return best ? best.bitmap : null;
  }

  private requestBitmap(clipIndex: number, frameIndex: number): void {
    const key = `${clipIndex}:${frameIndex}`;
    if (this.bitmaps.has(key) || this.loadingBitmaps.has(key)) return;
    const clip = this.clips.get(clipIndex);
    if (!clip || !clip.frames[frameIndex]) return;

    this.loadingBitmaps.add(key);
    createImageBitmap(clip.frames[frameIndex])
      .then((bitmap) => {
        this.loadingBitmaps.delete(key);
        if (this.disposed) {
          bitmap.close();
          return;
        }
        this.bitmaps.set(key, {
          key,
          clipIndex,
          frameIndex,
          bitmap,
          lastUsed: ++this.tickCounter,
        });
        this.evictIfNeeded();
      })
      .catch(() => {
        this.loadingBitmaps.delete(key);
      });
  }

  prewarmClip(clipIndex: number, forward: boolean): void {
    const clip = this.clips.get(clipIndex);
    if (!clip || clip.frames.length === 0) return;
    const len = clip.frames.length;
    const count = Math.min(10, len);
    for (let k = 0; k < count; k++) {
      this.requestBitmap(clipIndex, forward ? k : len - 1 - k);
    }
  }

  private evictIfNeeded(): void {
    const MAX_CACHE = 64;
    if (this.bitmaps.size <= MAX_CACHE) return;
    const entries = Array.from(this.bitmaps.values()).sort((a, b) => a.lastUsed - b.lastUsed);
    while (this.bitmaps.size > MAX_CACHE && entries.length > 0) {
      const oldest = entries.shift()!;
      this.bitmaps.delete(oldest.key);
      oldest.bitmap.close();
    }
  }

  private pumpQueue(): void {
    if (!this.workerBlobUrl || this.disposed) return;
    while (this.activeWorkers < this.maxWorkers && this.queue.length > 0) {
      const nextIdx = this.queue.shift()!;
      const def = CLIPS[nextIdx];
      if (!def) continue;
      this.spawnWorker(def.index, def.url, def.skipFrames);
    }
  }

  private acquireWorker(): Worker {
    const existing = this.idleWorkers.pop();
    if (existing) return existing;
    const w = new Worker(this.workerBlobUrl!);
    this.allWorkers.add(w);
    return w;
  }

  private spawnWorker(clipIndex: number, url: string, skipFrames: number[]): void {
    this.activeWorkers++;
    const loadingSnap: ClipStateSnapshot = { status: 'loading', progress: 0 };
    this.status.set(clipIndex, loadingSnap);
    this.onProgress?.(clipIndex, loadingSnap);

    const worker = this.acquireWorker();
    let finished = false;
    const finish = (reusable: boolean) => {
      if (finished) return;
      finished = true;
      worker.onmessage = null;
      worker.onerror = null;
      if (reusable && !this.disposed) {
        this.idleWorkers.push(worker);
      } else {
        this.allWorkers.delete(worker);
        worker.terminate();
      }
      this.activeWorkers--;
      this.pumpQueue();
    };

    worker.onmessage = (ev) => {
      if (this.disposed) {
        finish(false);
        return;
      }
      const msg = ev.data;
      if (msg.type === 'progress') {
        const snap: ClipStateSnapshot = { status: 'loading', progress: msg.progress };
        this.status.set(clipIndex, snap);
        this.onProgress?.(clipIndex, snap);
      } else if (msg.type === 'done') {
        this.clips.set(clipIndex, { index: clipIndex, frames: msg.frames });
        const snap: ClipStateSnapshot = { status: 'ready', progress: 1 };
        this.status.set(clipIndex, snap);
        // Pre-warm first and last 8 frame bitmaps so handovers & trip starts are hitch-free
        const len = msg.frames.length;
        const warmCount = Math.min(8, len);
        for (let k = 0; k < warmCount; k++) {
          this.requestBitmap(clipIndex, k);
          this.requestBitmap(clipIndex, len - 1 - k);
        }
        this.onProgress?.(clipIndex, snap);
        finish(true);
      } else if (msg.type === 'error') {
        const snap: ClipStateSnapshot = { status: 'error', progress: 0 };
        this.status.set(clipIndex, snap);
        this.onProgress?.(clipIndex, snap);
        finish(true);
      }
    };

    worker.onerror = () => {
      if (!this.disposed) {
        const snap: ClipStateSnapshot = { status: 'error', progress: 0 };
        this.status.set(clipIndex, snap);
        this.onProgress?.(clipIndex, snap);
      }
      finish(false);
    };

    worker.postMessage({
      clipIndex,
      url,
      width: this.frameWidth,
      height: this.frameHeight,
      skipFrames,
    });
  }

  dispose(): void {
    this.disposed = true;
    for (const w of this.allWorkers) {
      w.terminate();
    }
    this.allWorkers.clear();
    this.idleWorkers = [];
    for (const entry of this.bitmaps.values()) {
      entry.bitmap.close();
    }
    this.bitmaps.clear();
    if (this.workerBlobUrl) {
      URL.revokeObjectURL(this.workerBlobUrl);
      this.workerBlobUrl = null;
    }
  }
}
