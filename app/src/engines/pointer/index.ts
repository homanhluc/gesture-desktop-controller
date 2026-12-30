/** Từ chỗ bàn tay ra chỗ con trỏ trên desktop: điểm được theo, tầm tay, làm mượt, và bố cục các màn hình. */
export { CALIBRATION_STEPS, calibrationStep, startCalibration, stepCalibration, type CalibrationProblem, type CalibrationState, type CalibrationStep, type HandAt } from './calibration';
export { trackControl, TRAIL_MS, type ControlState } from './control';
export { handZone, initialCursor, pixelsPerPalm, stepCursor, type CursorContext, type CursorState } from './cursor';
export { rangeFor, type Range } from './range';
export { settle, type Shift, type Trail } from './settle';
export { displayAt, layoutSignature, markMirrors, nearestDisplay, nextDisplay, switchTarget, usable, type Direction, type Display } from './topology';
