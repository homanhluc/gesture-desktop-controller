import type { Point } from '../shared/geometry';
import { calibrationTargets, fitCalibration, initialDwell, stepDwell, type CalibrationFit, type CalibrationProblem, type CalibrationSample, type Dwell } from './calibration';
import type { Display } from './topology';

export interface CalibratorState {
  scope: string;
  region: readonly Display[];
  targets: readonly Point[];
  samples: readonly CalibrationSample[];
  dwell: Dwell;
  progress: number;
  /** Lý do lần đo trước không dùng được; người dùng đang làm lại từ điểm đầu. */
  problem: CalibrationProblem | null;
  fit: Extract<CalibrationFit, { ok: true }> | null;
}

export const startCalibration = (scope: string, region: readonly Display[]): CalibratorState => ({
  scope, region, targets: calibrationTargets(region), samples: [], dwell: initialDwell(), progress: 0, problem: null, fit: null,
});

/** Nhận vị trí tay mỗi khung hình, lần lượt qua từng mục tiêu. Đo hỏng thì tự quay lại điểm đầu kèm lý do. */
export function stepCalibration(state: CalibratorState, hand: { control: Point; palm: Point } | null, t: number): CalibratorState {
  if (state.fit) return state;
  const { state: dwell, progress, sample } = stepDwell(state.dwell, hand, t);
  if (!sample) return { ...state, dwell, progress };
  const samples = [...state.samples, { ...sample, target: state.targets[state.samples.length]! }];
  const next = { ...state, dwell, progress: 0, samples, problem: null };
  if (samples.length < state.targets.length) return next;
  const fit = fitCalibration(samples, state.region);
  return fit.ok ? { ...next, fit } : { ...next, samples: [], problem: fit.problem };
}
