import logo from '../../assets/banner/logo.svg'
import { u } from './bannerUnits'

/** The logo and "PG Page", the title's second line. */
export function Wordmark() {
  return (
    <span className="flex items-center font-bold whitespace-nowrap" style={{ gap: u(16) }}>
      <img src={logo} alt="" style={{ width: u(73.95), height: u(62) }} />
      <span>PG Page</span>
    </span>
  )
}
