import { SERIES_LIGHT } from './metrics';

/** Couleur stable pour une étiquette : la même étiquette a toujours la même couleur. */
export function labelColor(label: string): string {
  let h = 0;
  for (const ch of label.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SERIES_LIGHT[h % SERIES_LIGHT.length];
}
