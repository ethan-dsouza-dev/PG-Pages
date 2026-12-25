import { cx } from './cx'
import { ComingSoonHint } from './ComingSoonHint'
import { logPlaceholder, placeholderAttrs } from './placeholder'

type SpeechBubbleProps = {
  /** The two lines of text, which together are the accessible name. */
  lines: readonly [string, string]
  /** Sets the size. */
  className?: string
} & ({ onClick: () => void; placeholder?: never } | { placeholder: true; onClick?: never })

/** A grey oval button that reads as something Pidgey says. */
export function SpeechBubble({ lines, className, ...behavior }: SpeechBubbleProps) {
  const isPlaceholder = behavior.placeholder === true
  return (
    <button
      type="button"
      {...(isPlaceholder ? placeholderAttrs : {})}
      onClick={isPlaceholder ? () => logPlaceholder(lines.join(' ')) : behavior.onClick}
      className={cx(
        'interactive flex items-center justify-center rounded-[50%] bg-surface-panel text-center whitespace-nowrap',
        className,
      )}
    >
      <span>
        {lines[0]} <br />
        {lines[1]}
        {isPlaceholder && <ComingSoonHint />}
      </span>
    </button>
  )
}
