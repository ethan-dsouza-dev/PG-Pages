/**
 * A length from the banner's Figma frame, in design pixels. One design pixel is
 * `--banner-unit` (tokens.css), so the banner's artwork scales as one piece.
 */
export const u = (designPx: number) => `calc(${designPx} * var(--banner-unit))`
