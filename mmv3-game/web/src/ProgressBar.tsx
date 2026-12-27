import { useText } from './i18n.ts'

/** 完成度，數字和長條。 */
export default function ProgressBar({ proved, total }: { proved: number; total: number }) {
  const text = useText()
  const isComplete = proved === total && total !== 0
  return (
    <span className="d-inline-flex align-items-center gap-2" title={text.progress(proved, total)}>
      <span className="progress" role="progressbar" aria-label={text.progress(proved, total)} aria-valuenow={proved} aria-valuemin={0} aria-valuemax={total}>
        <span className="progress-bar bg-success" style={{ width: `${total === 0 ? 0 : (proved / total) * 100}%` }} />
      </span>
      <span className={`progress-count small ${isComplete ? 'text-success' : 'text-body-secondary'}`}>{proved}/{total}{isComplete && ' ✓'}</span>
    </span>
  )
}
