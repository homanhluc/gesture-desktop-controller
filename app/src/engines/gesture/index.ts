/** Từ landmark của từng khung hình ra cú chạm nào vừa bắt đầu, đang giữ hay vừa nhả, và bàn tay đang ở đâu. Không biết gì về màn hình hay chuột. */
export { initialGesture, stepGesture, type GestureFrame, type GestureState } from './gesture';
export type { HandFeatures, HandSample, Pair } from './landmarks';
export { initialPresence, stepPresence, type PresenceState } from './presence';
export { jointsOf, shapeOf, type HandShape } from './shape';
export { initialSigns, REPEAT, SAMPLE_HOLD_MS, SAMPLE_TAKES, startSampling, stepSampling, stepSigns, type Sampling, type Sign, type SignState } from './signs';
