// Pictures for identity verification, before they leave the browser. No framework, so it can be tested on its own.
export const MAX_SIDE = 2000;

export const COUNTRIES = ('AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET '
  + 'FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO '
  + 'MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TW TZ '
  + 'UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW').split(' ');

export function countryName(code, language) {
  try { return new Intl.DisplayNames([language || 'en'], { type: 'region' }).of(code) || code; } catch { return code; }
}
export const day = (value) => value ? String(value).slice(0, 10) : '';
/** Still moving by itself: worth asking again in a moment. */
export const isWorking = (status) => status === 'SUBMITTED' || status === 'PROCESSING';

/** The size to draw at: never larger than MAX_SIDE, never enlarged. */
export function fit(width, height, side = MAX_SIDE) {
  const scale = Math.min(1, side / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

/** Draws the source on a canvas and encodes a new JPEG: only pixels get through, not location, device or date. */
export function redraw(source, width, height) {
  const [w, h] = fit(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').drawImage(source, 0, 0, w, h);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('stir.errorIDENTITY_IMAGE_UNREADABLE')), 'image/jpeg', 0.92));
}
export async function pictureBlob(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try { return await redraw(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}
