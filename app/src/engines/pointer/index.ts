/** Từ chỗ bàn tay ra chỗ con trỏ trên màn hình: tầm tay, làm mượt, và bố cục các màn. */
export { CALIBRATION_STEPS, calibrationStep, startCalibration, stepCalibration, type CalibrationProblem, type CalibrationState, type CalibrationStep, type HandAt } from './calibration';
export { handZone, initialCursor, stepCursor, type CursorContext, type CursorState } from './cursor';
export { distanceTo, findTarget, landOn, NO_AIM, reachOn, stepAim, type Aim } from './magnet';
export { objectsAround, unitOf, type Picture, type Seen } from './objects';
export { headAt, rangeFor, remember } from './posture';
export { DEFAULT_RANGE, evened } from './range';
export { initialLean, LEAN_HOLD_MS, LEAN_SLACK, stepLean, type LeanState } from './lean';
export { isClosing, isExtending, isOpening, isReaching, isTapping, settle, TRAIL_MS, type Shift, type Trail } from './settle';
export { isStickHeld, startHoming, startStick, stepHoming, stepStick, type HomingState, type StickInput, type StickState } from './stick';
export { displayAt, layoutSignature, markMirrors, targetOf, usable, type Display } from './topology';
