import { CATEGORIES } from '../types';

/** Geometry for a regular pentagon chart (one corner per category). */
export function radarPoint(index: number, value: number, max: number, radius: number, centre: number) {
  const angle = ((Math.PI * 2) / CATEGORIES.length) * index - Math.PI / 2;
  const ratio = Math.min(Math.max(Number(value) / max, 0), 1);
  return { x: centre + ratio * radius * Math.cos(angle), y: centre + ratio * radius * Math.sin(angle) };
}

/** Where a category label goes: `distance` pixels from the centre, not clamped to the chart. */
export function radarLabelPoint(index: number, distance: number, centre: number) {
  const angle = ((Math.PI * 2) / CATEGORIES.length) * index - Math.PI / 2;
  return { x: centre + distance * Math.cos(angle), y: centre + distance * Math.sin(angle) };
}
