/**
 * RAWG serves full-size screenshots (often 1920px wide and several MB). Its
 * media CDN also serves resized copies at /media/resize/<width>/-/..., so
 * cards ask for the width they display at: about 55 KB instead of 3.7 MB.
 */
export function coverUrl(url: string, width: 640 | 1280 = 640) {
  const prefix = 'https://media.rawg.io/media/';
  if (!url.startsWith(prefix)) return url;
  const rest = url.slice(prefix.length);
  if (rest.startsWith('crop/') || rest.startsWith('resize/')) return url;
  return `${prefix}resize/${width}/-/${rest}`;
}
