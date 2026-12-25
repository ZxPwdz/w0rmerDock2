/** The size of the titles, see top.css. */
const SIZE = 12.5;
const pen = new OffscreenCanvas(1, 1).getContext('2d')!;

export function textWidth(text: string, font: string): number {
  pen.font = `${SIZE}px ${font}`;
  return pen.measureText(text).width;
}
