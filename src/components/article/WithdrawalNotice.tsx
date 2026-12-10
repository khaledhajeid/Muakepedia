import { ar } from '@/i18n/ar'
import type { WithdrawalNotice as Notice } from '@/lib/withdrawal'

const t = ar.withdrawals.notice

const dateFormat = new Intl.DateTimeFormat('ar-u-nu-arab', {
  dateStyle: 'long',
  timeZone: 'Asia/Riyadh',
})

/**
 * What a withdrawn article's addresses show (P2-20; COPE): the title, so the reader knows
 * what they followed, and the withdrawal with its date and reason. The text is gone.
 */
export function WithdrawalNotice({ notice }: { notice: Notice }) {
  return (
    <article className="mk-article mx-auto max-w-page px-5 pb-16 sm:px-8">
      <p className="mk-preview-strip mk-withdrawn__strip">
        <strong>{t.label}</strong>
        <span lang="en" dir="ltr">
          {notice.code}
        </span>
      </p>
      <header className="mk-article__head">
        <h1>{notice.titleAr}</h1>
      </header>
      <section className="mk-withdrawn" aria-labelledby="mk-withdrawn-reason">
        {notice.withdrawnAt && (
          <p className="mk-withdrawn__when">
            <time dateTime={notice.withdrawnAt}>
              {t.body(dateFormat.format(new Date(notice.withdrawnAt)))}
            </time>
          </p>
        )}
        <h2 id="mk-withdrawn-reason">{t.reason}</h2>
        <p className="mk-withdrawn__reason">{notice.reason}</p>
        <p className="mk-withdrawn__kept">{t.kept}</p>
      </section>
    </article>
  )
}
