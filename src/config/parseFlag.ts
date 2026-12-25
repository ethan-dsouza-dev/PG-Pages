/** Parses a boolean env value. Accepts true/false, 1/0, yes/no, on/off (any case); anything else gives `fallback`. */
export function parseBooleanFlag(value: string | undefined, fallback: boolean): boolean {
  const normalized = value?.trim().toLowerCase()
  if (normalized === undefined || normalized === '') return fallback
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true
  if (['false', '0', 'no', 'off'].includes(normalized)) return false
  return fallback
}
