// Certificates (codelab/certificates/api.py). Rows keep the server's field names, in camelCase.
import { camelKeys } from '../camelKeys.js'
import { ApiError, get, post, sitePrefix } from './api.js'

const method = (name, args) => {
  const qs = new URLSearchParams(Object.entries(args ?? {}).filter(([, v]) => v != null && v !== ''))
  return `${sitePrefix}/api/method/codelab.api.${name}${[...qs].length ? `?${qs}` : ''}`
}

export const getMyCertificates = async () => camelKeys(await get('get_my_certificates'))

/** Links, not fetches: the browser downloads (or shows) the file with the session cookie, and the server checks who is asking. */
export const certificateFileUrl = (name, format = 'pdf', inline = false) => method('download_certificate', { name, format, inline: inline ? 1 : null })
export const previewUrl = (name) => method('preview_certificate', { name })
export const classZipUrl = (className, course) => method('download_class_zip', { class_name: className, course })

export const verifyLink = (certificateId) => `${globalThis.location?.origin ?? ''}${sitePrefix}/verify/${encodeURIComponent(certificateId)}`

export async function listCertificates(filters = {}, { limit = 50, offset = 0 } = {}) {
  const f = {
    organisation: filters.organisation,
    class_name: filters.className,
    course: filters.course,
    status: filters.status,
    search: filters.search,
  }
  const clean = Object.fromEntries(Object.entries(f).filter(([, v]) => v))
  return camelKeys(await get('list_certificates', { filters: JSON.stringify(clean), limit, offset }))
}

export const approveCertificates = async (names, email = false) => camelKeys(await post('approve_certificates', { names, email: email ? 1 : 0 }))
export const revokeCertificate = async (name, reason) => camelKeys(await post('revoke_certificate', { name, reason }))
export const reissueCertificate = async (name) => camelKeys(await post('reissue_certificate', { name }))
export const sendCertificateEmail = async (name) => camelKeys(await post('send_certificate_email', { name }))

export const getCertificateOverview = async () => camelKeys(await get('get_certificate_overview'))
export const getEligibilityReport = async ({ course, className } = {}) =>
  camelKeys(await get('get_eligibility_report', { course, class_name: className }))
export const getClassCertificates = async (className) => camelKeys(await get('get_class_certificates', { class_name: className }))

/** The public check. "No such certificate" (404) and "too many checks" (429) are answers, not errors. */
export async function verifyCertificate(certificateId) {
  try {
    return { ...camelKeys(await get('verify_certificate', { certificate_id: certificateId })) }
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { status: 'not_found' }
    if (e instanceof ApiError && e.status === 429) return { status: 'limited' }
    throw e
  }
}
