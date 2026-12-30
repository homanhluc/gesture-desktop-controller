import type { Metrics } from '../shared/ipc';

const WINDOW = 90;
const percentile = (values: readonly number[], p: number) => (values.length === 0 ? 0 : [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]!);

/** Số đo trên 90 khung gần nhất (khoảng 3 giây), nên phản ánh hiện tại chứ không phải trung bình từ đầu. */
export class MetricsWindow {
  private samples: readonly { t: number; inference: number; latency: number }[] = [];
  private usage = { cpuPercent: 0, memoryMb: 0 };

  add(t: number, inference: number, latency: number): void {
    this.samples = [...this.samples.slice(1 - WINDOW), { t, inference, latency }];
  }
  setUsage(cpuPercent: number, memoryMb: number): void { this.usage = { cpuPercent, memoryMb }; }
  reset(): void { this.samples = []; }

  get current(): Metrics {
    const [inference, latency] = [this.samples.map((s) => s.inference), this.samples.map((s) => s.latency)];
    const span = this.samples.length > 1 ? this.samples.at(-1)!.t - this.samples[0]!.t : 0;
    return {
      fps: span > 0 ? ((this.samples.length - 1) * 1000) / span : 0,
      inferenceMs: percentile(inference, 0.5), inferenceP95: percentile(inference, 0.95),
      latencyMs: percentile(latency, 0.5), latencyP95: percentile(latency, 0.95), ...this.usage,
    };
  }
}
