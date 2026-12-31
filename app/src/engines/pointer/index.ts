/** Từ chỗ bàn tay ra chỗ con trỏ trên màn hình: tầm tay, làm mượt, và bố cục các màn. */
export { CALIBRATION_STEPS, calibrationStep, startCalibration, stepCalibration, type CalibrationProblem, type CalibrationState, type CalibrationStep, type HandAt } from './calibration';
export { handZone, initialCursor, pixelsPerPalm, stepCursor, type CursorContext, type CursorState } from './cursor';
export { DEFAULT_RANGE, evened } from './range';
export { isClosing, settle, TRAIL_MS, type Shift, type Trail } from './settle';
export { displayAt, layoutSignature, markMirrors, targetOf, usable, type Display } from './topology';
