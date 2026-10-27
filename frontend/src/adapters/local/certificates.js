// The local demo has no accounts, classes or final tests, so it has no certificates.
const unavailable = async () => {
  throw new Error('Certificates need a Code Lab server. They are not part of the local demo.')
}

export const getMyCertificates = async () => []
export const certificateFileUrl = () => ''
export const previewUrl = () => ''
export const classZipUrl = () => ''
export const verifyLink = (certificateId) => `${globalThis.location?.origin ?? ''}/verify/${encodeURIComponent(certificateId)}`
export const listCertificates = unavailable
export const approveCertificates = unavailable
export const revokeCertificate = unavailable
export const reissueCertificate = unavailable
export const sendCertificateEmail = unavailable
export const getCertificateOverview = unavailable
export const getEligibilityReport = unavailable
export const getClassCertificates = unavailable
export const verifyCertificate = async () => ({ status: 'not_found' })
