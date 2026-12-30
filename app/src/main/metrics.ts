import { ENGINES, type EngineName, type EngineTime, type Metrics } from '../shared/ipc';

const WINDOW = 90;
export type EngineTimes = Readonly<Record<EngineName, number>>;
const percentile = (values: readonly number[], p: number) => (values.length === 0 ? 0 : [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))]!);
const summary = (values: readonly number[]): EngineTime => ({ ms: percentile(values, 0.5), p95: percentile(values, 0.95) });

/** Số đo trên 90 khung gần nhất (khoảng 3 giây), nên phản ánh hiện tại chứ không phải trung bình từ đầu. */
export class MetricsWindow {
  private samples: readonly { t: number; latency: number; times: EngineTimes }[] = [];
  private usage = { cpuPercent: 0, memoryMb: 0 };

  add(t: number, latency: number, times: EngineTimes): void {
    this.samples = [...this.samples.slice(1 - WINDOW), { t, latency, times }];
  }
  setUsage(cpuPercent: number, memoryMb: number): void { this.usage = { cpuPercent, memoryMb }; }
  reset(): void { this.samples = []; }

  get current(): Metrics {
    const span = this.samples.length > 1 ? this.samples.at(-1)!.t - this.samples[0]!.t : 0;
    const latency = summary(this.samples.map((s) => s.latency));
    return {
      fps: span > 0 ? ((this.samples.length - 1) * 1000) / span : 0,
      latencyMs: latency.ms, latencyP95: latency.p95,
      engines: Object.fromEntries(ENGINES.map((name) => [name, summary(this.samples.map((s) => s.times[name]))])) as Metrics['engines'],
      ...this.usage,
    };
  }
}
