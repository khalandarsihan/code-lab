import { ArrowLeft, Printer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router-dom'
import { usePageTitle } from '../hooks/usePageTitle.js'
import RichText from '../tasks/RichText.jsx'
import { tipSheet } from './parentTips.js'
import './parent-tips.css'

/** /course/:slug/lesson/:lessonId/parent-tips - a one-page sheet for parents, made to be printed (see parent-tips.css). */
export default function ParentTipsPage() {
  const { slug, lessonId } = useParams()
  const { t, i18n } = useTranslation()
  usePageTitle(t('parentTips.title'))
  const sheet = tipSheet(lessonId, i18n.language)
  const back = `/course/${slug}/lesson/${encodeURIComponent(lessonId)}`
  return (
    <div className="ds-app tips-page">
      <div className="tips-actions no-print">
        <Link className="btn btn-small" to={back}><ArrowLeft size={16} aria-hidden="true" className="ds-icon-flip" /> {t('parentTips.back')}</Link>
        {sheet && <button type="button" className="btn btn-primary btn-small" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> {t('parentTips.print')}</button>}
      </div>
      {sheet ? (
        <article className="tips-sheet" lang={sheet.lang} dir={sheet.lang === 'ar' ? 'rtl' : 'ltr'}>
          <RichText text={sheet.text} />
        </article>
      ) : (
        <p role="alert">{t('parentTips.none')}</p>
      )}
    </div>
  )
}
