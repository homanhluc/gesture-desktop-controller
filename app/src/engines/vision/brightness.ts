const [WIDTH, HEIGHT] = [32, 18];
const EVERY_FRAMES = 15;

/** Độ sáng trung bình 0..1, đo thưa trên ảnh thu nhỏ để gợi ý chỉnh ánh sáng. */
export function createBrightnessMeter(): (frame: VideoFrame) => number | null {
  const context = new OffscreenCanvas(WIDTH, HEIGHT).getContext('2d', { willReadFrequently: true })!;
  let count = 0;
  return (frame) => {
    if (count++ % EVERY_FRAMES !== 0) return null;
    context.drawImage(frame, 0, 0, WIDTH, HEIGHT);
    const { data } = context.getImageData(0, 0, WIDTH, HEIGHT);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
    return sum / (WIDTH * HEIGHT * 255);
  };
}
