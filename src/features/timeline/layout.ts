/*
 * Tier-3 (component) tokens for the day sheet, in px at the 1440px reference
 * width. They live here instead of in tokens.css because positioning tasks
 * needs plain numbers. Scaled from the Figma file "Dec 23 Current".
 */
export const SHEET = {
  /** Height of one hour. */
  rowHeight: 38,
  /** Dropped tasks snap to quarter hours. */
  snapHours: 0.25,
} as const

/** The sheet's columns: three categories, then the hour axis. */
export const SHEET_COLUMNS = 'grid grid-cols-[repeat(3,minmax(0,1fr))_16%]'

/** `hours` as a CSS length. */
export const hoursToPx = (hours: number) => hours * SHEET.rowHeight
