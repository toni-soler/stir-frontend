// Amount helpers for the governed credit floor (credit-floor.jsx). Pure, so they are tested in Node.
// A floor is a non-positive whole number of minor units ("-50000"); people type and read its depth,
// a positive amount in units ("500.00" with scale 2).

/** "How far below zero", typed as a positive amount in units, to the floor in minor units; null if not a valid amount. */
export function floorToMinor(depthText, scale) {
  const text = String(depthText ?? '').trim().replace(',', '.');
  const match = new RegExp(`^([0-9]{1,24})(?:[.]([0-9]{0,${scale}}))?$`).exec(text);
  if (!match) return null;
  const minor = (match[1] + (match[2] || '').padEnd(scale, '0')).replace(/^0+(?=\d)/, '');
  return minor === '0' ? '0' : '-' + minor;
}

/** The depth (positive amount in units) a floor in minor units allows. */
export function depthOf(floorMinor, scale) {
  const digits = String(floorMinor ?? '0').replace(/^-/, '').padStart(scale + 1, '0');
  return scale > 0 ? digits.slice(0, digits.length - scale) + '.' + digits.slice(digits.length - scale) : digits;
}
