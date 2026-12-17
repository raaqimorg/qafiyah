export const ESC = String.fromCodePoint(27);
const supportsColor = process.stdout.isTTY && (process.env['NO_COLOR'] ?? '') === '';

const paint = (code: number) => (text: string) =>
  supportsColor ? `${ESC}[${code}m${text}${ESC}[0m` : text;

export const dim = paint(2);
export const bold = paint(1);
export const green = paint(32);
export const red = paint(31);
export const yellow = paint(33);
export const cyan = paint(36);
export const magenta = paint(35);

export const formatMs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
