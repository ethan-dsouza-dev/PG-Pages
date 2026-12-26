import type { CSSProperties } from 'react'
import beak from '../../assets/banner/pidgey-beak.svg'
import body from '../../assets/banner/pidgey-body.svg'
import bread from '../../assets/banner/bread.svg'
import feet from '../../assets/banner/pidgey-feet.svg'
import head from '../../assets/banner/pidgey-head.svg'
import tail from '../../assets/banner/pidgey-tail.svg'
import wing from '../../assets/banner/pidgey-wing.svg'
import { cx } from '../../ui'
import { u } from './bannerUnits'

/** Back to front. `box` places the part in Pidgey's frame; `bleed` lets its outline spill past the box. */
const PARTS = [
  { src: feet, box: '78.32% 26.02% 9.46% 37.14%', bleed: '-5.99% -1.94%' },
  { src: tail, box: '65.23% 71.97% 22.91% 9.13%', bleed: '-6.58% -4.04%' },
  { src: body, box: '10.42% 13.76% 17.47% 13.46%', bleed: '-1.15% -1.11%' },
  { src: head, box: '10.42% 15.14% 45.78% 40.26%', bleed: '-1.89% 0 0 0' },
  { src: beak, box: '21.03% 25.56% 70.41% 65.38%', bleed: '-7.4% -7.37% -7.98% -6.84%' },
  { src: wing, box: '33.3% 48.36% 31.23% 13.46%', bleed: '-2.2% -2%' },
]

/** Pidgey holding a slice of bread with a to-do list on it. Decorative. */
export function Pidgey({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      className={cx('pointer-events-none', className)}
      style={{ width: u(236.53), height: u(231.22), transform: 'rotate(7.01deg) skewX(-0.8deg)', ...style }}
    >
      {PARTS.map(({ src, box, bleed }) => (
        <div key={box} className="absolute" style={{ inset: box }}>
          <div className="absolute" style={{ inset: bleed }}>
            <img src={src} alt="" className="block size-full max-w-none" />
          </div>
        </div>
      ))}
      {/* The bread is drawn mirrored; its text is mirrored back. */}
      <div
        className="absolute"
        style={{
          left: u(113.32),
          top: u(50.55),
          width: u(96.24),
          height: u(96.24),
          transform: 'rotate(36.14deg) scaleX(-1)',
        }}
      >
        <img
          src={bread}
          alt=""
          className="absolute max-w-none"
          style={{ left: u(0), top: u(0), width: u(94), height: u(94), transform: 'rotate(13.9deg)' }}
        />
        <div
          className="absolute flex items-center justify-center leading-tight whitespace-nowrap"
          style={{ left: u(26.3), top: u(14.94), width: u(42.55), height: u(47.21), fontSize: u(10) }}
        >
          <div className="text-center" style={{ transform: 'rotate(-150.92deg) scaleY(-1)' }}>
            Todo
            <br />• --
            <br />• --
          </div>
        </div>
      </div>
    </div>
  )
}
