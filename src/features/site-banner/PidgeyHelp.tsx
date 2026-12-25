import { cx, SpeechBubble } from '../../ui'
import { u } from './bannerUnits'
import { Pidgey } from './Pidgey'

/** Pidgey the pigeon and the three things it offers to help with. */
export function PidgeyHelp({ labelClassName }: { labelClassName: string }) {
  return (
    <div role="group" aria-label="Pidgey can help!" className="flex shrink-0 items-center font-banner">
      <div aria-hidden="true" className="relative" style={{ width: u(397), height: u(286) }}>
        <Pidgey className="absolute" style={{ left: u(146), top: u(40) }} />
        <p
          className={cx('absolute text-banner-nav whitespace-nowrap', labelClassName)}
          style={{ left: u(3), top: u(93), transform: 'rotate(-14.35deg) skewX(1.58deg)' }}
        >
          Pidgey can help!
        </p>
      </div>
      {/* Bubbles are sized in em, so they always fit their text. */}
      <ul className="relative flex flex-col text-banner-bubble" style={{ marginLeft: u(-42) }}>
        {/* PLACEHOLDER: a how-to guide. */}
        <li>
          <SpeechBubble lines={['How do I', 'use my PG Page?']} className="h-[4.11em] w-[10.92em]" placeholder />
        </li>
        {/* PLACEHOLDER(LP-2.4): opens Guided Day Planning once that page exists. */}
        <li className="mt-[0.28em] ml-[2.82em]">
          <SpeechBubble lines={['Help me', 'Plan my Day!']} className="h-[4.11em] w-[9.21em]" placeholder />
        </li>
        {/* PLACEHOLDER: goal planning. */}
        <li className="mt-[0.39em] ml-[0.7em]">
          <SpeechBubble lines={['Help me', 'Reach a goal!']} className="h-[4.28em] w-[10.21em]" placeholder />
        </li>
      </ul>
    </div>
  )
}
