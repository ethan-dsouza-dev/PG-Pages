import { TimelinePanel } from '../timeline/TimelinePanel'
import { DayActions } from './DayActions'
import { GoalSections } from './GoalSections'
import { PageHeader } from './PageHeader'
import { PageUtilities } from './PageUtilities'
import { useDailyReset } from './useDailyReset'

const TITLE_ID = 'pg-page-title'

/**
 * The PG Page section of the page stack. It paints its own full-bleed cream,
 * then stacks the banner, the day sheet, and the tasks and goals folder.
 */
export function PGPageView() {
  // LP-5.3: automatic daily reset while the page is open.
  useDailyReset()
  return (
    <section aria-labelledby={TITLE_ID} className="bg-surface-page">
      <PageHeader titleId={TITLE_ID} />
      <div className="mx-auto flex max-w-page flex-col gap-10 px-6 py-10 sm:px-16">
        <div className="mx-auto flex w-full max-w-sheet flex-col gap-6">
          <PageUtilities />
          <TimelinePanel goals={<GoalSections />} />
          <DayActions />
        </div>
      </div>
    </section>
  )
}
