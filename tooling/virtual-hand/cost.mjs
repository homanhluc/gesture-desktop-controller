// HandLandmarker có rẻ hơn GestureRecognizer mà landmark vẫn y hệt không: node tooling/virtual-hand/cost.mjs <hand_landmarker.task>
// File model đó app không dùng nên phải tự tải. Chừng một phút, dùng GPU, chạy lúc app đang tắt.
import { resolve } from 'node:path';
import { runJob } from './launch.mjs';

if (!process.argv[2]) throw new Error('Thiếu đường dẫn tới hand_landmarker.task');
runJob({ type: 'job-cost', frames: 240, rounds: 3, model: resolve(process.argv[2]) });
