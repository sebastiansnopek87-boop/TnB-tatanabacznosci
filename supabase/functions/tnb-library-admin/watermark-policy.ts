export const WATERMARK_SPEC = { sizeMm: 8, rightMm: 4, bottomMm: 3 } as const;
export const WATERMARK_PRODUCER = "TATA NA BACZNOŚCI — znak wodny TNB";
export const WATERMARK_MIN_PAGE_WIDTH_MM = 60;
const POINTS_PER_MM = 72 / 25.4;

export function isPdfFile(bytes: Uint8Array): boolean {
  return bytes.length > 5 && String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
}

export function getWatermarkPlacement(cropBox: { x: number; y: number; width: number }) {
  if (!Number.isFinite(cropBox.x) || !Number.isFinite(cropBox.y) || !Number.isFinite(cropBox.width) || cropBox.width < WATERMARK_MIN_PAGE_WIDTH_MM * POINTS_PER_MM) return null;
  const size = WATERMARK_SPEC.sizeMm * POINTS_PER_MM;
  return {
    x: cropBox.x + cropBox.width - WATERMARK_SPEC.rightMm * POINTS_PER_MM - size,
    y: cropBox.y + WATERMARK_SPEC.bottomMm * POINTS_PER_MM,
    width: size,
    height: size,
  };
}
