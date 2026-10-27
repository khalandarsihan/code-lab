// Certificates of completion. `@backend` is chosen at build time (see lessonAdapter.js).
// Students:
//   getMyCertificates() -> Promise<[Certificate]>   their own APPROVED certificates (the local demo has none)
//   certificateFileUrl(name, 'pdf' | 'png', inline) -> string   a link that downloads (or shows) the file; the server checks who is asking
// Managers (Frappe only; the local demo rejects these):
//   listCertificates(filters, { limit, offset }) -> { rows, total, counts }       filters: organisation, className, course, status, search
//   approveCertificates(names, email) -> { approved, failed: [{ name, reason }], emailed }
//   revokeCertificate(name, reason), reissueCertificate(name), sendCertificateEmail(name)
//   getCertificateOverview() -> { signingKeyConfigured, coursesNotIssuing, classesWithoutOrganisation, classes, courses, organisations }   the warnings and the filter choices
//   getEligibilityReport({ course, className }) -> the overview plus { rows, counts }: who is eligible and who is missing what
//   previewUrl(name), classZipUrl(className, course)
// Teachers (their own classes, read only) and managers:
//   getClassCertificates(className) -> { rows, courses, isManager }
// Anyone, no sign-in:
//   verifyCertificate(id) -> { status: 'valid' | 'revoked' | 'not_found' | 'limited', ... }   never throws for "no such certificate"
//   verifyLink(id) -> the public address printed on the certificate
export * from '@backend/certificates.js'
