/**
 * Frame timing. Drives the debug readout and adaptive quality: when a device cannot hold ~20 fps the session
 * lowers the mask resolution and detects every other frame, and tells the shopper once.
 */
export class PerformanceMonitor {
  fps = 0;
  detectMs = 0;
  renderMs = 0;
  private last = 0;
  private slowSince: number | null = null;

  tick(now: number) {
    if (this.last) {
      const instant = 1000 / Math.max(1, now - this.last);
      this.fps = this.fps ? this.fps * 0.9 + instant * 0.1 : instant;
    }
    this.last = now;
  }

  sample(detectMs: number, renderMs: number) {
    this.detectMs = this.detectMs * 0.9 + detectMs * 0.1;
    this.renderMs = this.renderMs * 0.9 + renderMs * 0.1;
  }

  /** True once the frame rate has stayed under `floor` for three seconds. */
  isSlow(now: number, floor = 18): boolean {
    if (this.fps && this.fps < floor) {
      this.slowSince ??= now;
      return now - this.slowSince > 3000;
    }
    this.slowSince = null;
    return false;
  }

  reset() {
    this.fps = 0;
    this.last = 0;
    this.slowSince = null;
  }
}
