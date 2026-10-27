// Small pure helpers for the certificate screens (no React), so they are easy to test.

/** Badge tone for a certificate's own status (Draft | Approved | Revoked). */
export const STATUS_TONE = { Draft: 'warning', Approved: 'success', Revoked: 'danger' }

/** Badge tone for what a teacher sees per student and course. */
export const CLASS_STATUS_TONE = { not_eligible: 'neutral', waiting: 'warning', approved: 'success', revoked: 'danger' }

export const BAND_TONE = { Distinction: 'primary', Merit: 'accent', Pass: 'neutral' }

/** A mark like "46 / 50 (92%)", from numbers (the caller formats them for the language). */
export const markText = (cert, formatNumber, formatPercent) =>
  `${formatNumber(cert.marksObtained)} / ${formatNumber(cert.marksTotal)} (${formatPercent(cert.percentage)})`

/** Which of the selected rows each bulk action applies to: Drafts can be approved, Approved ones emailed. */
export function bulkTargets(rows, selected) {
  const chosen = rows.filter((r) => selected.has(r.name))
  return {
    approve: chosen.filter((r) => r.status === 'Draft').map((r) => r.name),
    email: chosen.filter((r) => r.status === 'Approved').map((r) => r.name),
    count: chosen.length,
  }
}

/** The ZIP needs one class; it holds the Approved certificates of that class (and of one course when the course filter is set). */
export const canDownloadZip = (filters) => Boolean(filters.className)

/** Filters as the server expects them: only what is set. */
export const cleanFilters = (filters) => Object.fromEntries(Object.entries(filters).filter(([, v]) => v))

/** The reason codes the server gives for "not eligible yet", in the order a teacher would act on them. */
export const MISSING_CODES = ['tasks_incomplete', 'no_attempt', 'not_marked', 'below_pass', 'no_organisation']

/** A certificate ID has this shape before the server checks its check characters (the page does not pretend to verify it). */
export const looksLikeCertificateId = (value) => typeof value === 'string' && /^[A-Za-z]{2,4}-\d{4}-\d{6}-[A-Za-z2-9]{4}$/.test(value.trim())
