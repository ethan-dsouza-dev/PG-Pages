/**
 * A length from the header's Figma frame, in design pixels. One design pixel is
 * `--header-unit` (tokens.css), so the banner's artwork scales as one piece.
 */
export const u = (designPx: number) => `calc(${designPx} * var(--header-unit))`
