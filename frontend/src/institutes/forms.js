// Plain functions for the institute and roster screens (no React), so they are easy to test. The server checks everything again.

export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{1,19}$/
export const HEX = /^#[0-9a-fA-F]{6}$/
export const MEMBERSHIP_ROLES = ['Institute Admin', 'Teacher', 'Student', 'Certificate Manager']

export const emptyInstituteForm = () => ({
  code: '', title: '', address: '', contactName: '', contactEmail: '', contactPhone: '',
  plan: '', maxStudents: 0, maxTeachers: 0, teachersMayEditRosters: false,
  shortName: '', taglineLine1: '', taglineLine2: '', accentPrimary: '#7B27C4', accentSecondary: '#20293A', footerText: '',
  signatoryName: '', signatoryTitle: '', idPrefix: '',
  logo: '', signatureImage: '',
})

/** The form for an institute that came from the server (`getInstitute`). */
export function formFromInstitute(i) {
  const b = i.branding ?? {}
  return {
    code: i.code, title: i.title, address: i.address, contactName: i.contactName, contactEmail: i.contactEmail, contactPhone: i.contactPhone,
    plan: i.plan, maxStudents: i.maxStudents, maxTeachers: i.maxTeachers, teachersMayEditRosters: Boolean(i.teachersMayEditRosters),
    shortName: b.shortName ?? '', taglineLine1: b.taglineLine1 ?? '', taglineLine2: b.taglineLine2 ?? '',
    accentPrimary: b.accentPrimary || '#7B27C4', accentSecondary: b.accentSecondary || '#20293A', footerText: b.footerText ?? '',
    signatoryName: b.signatoryName ?? '', signatoryTitle: b.signatoryTitle ?? '', idPrefix: b.idPrefix ?? '',
    logo: b.logo ?? '', signatureImage: b.signatureImage ?? '',
  }
}

/** What the form needs fixed, as { field: messageKey }. Empty = fine. `creating` also checks the code; `platform` the platform-only fields. */
export function validateInstituteForm(f, { creating = false, platform = false } = {}) {
  const errors = {}
  if (platform && !f.title.trim()) errors.title = 'institutes.errors.title'
  if (creating && !CODE_PATTERN.test(f.code.trim().toUpperCase().replace(/\s+/g, '-'))) errors.code = 'institutes.errors.code'
  if (f.contactEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.contactEmail.trim())) errors.contactEmail = 'institutes.errors.email'
  for (const k of ['accentPrimary', 'accentSecondary']) if (!HEX.test(f[k])) errors[k] = 'institutes.errors.colour'
  if (platform && f.idPrefix && !/^[A-Za-z]{2,4}$/.test(f.idPrefix.trim())) errors.idPrefix = 'institutes.errors.prefix'
  for (const k of ['maxStudents', 'maxTeachers']) if (!Number.isInteger(Number(f[k])) || Number(f[k]) < 0) errors[k] = 'institutes.errors.limit'
  return errors
}

/** The data `saveInstitute` sends. An institute admin sends only what they may change (the server refuses anything else). */
export function payloadFromForm(f, { creating = false, platform = false } = {}) {
  const branding = {
    short_name: f.shortName.trim(), tagline_line_1: f.taglineLine1.trim(), tagline_line_2: f.taglineLine2.trim(),
    accent_primary: f.accentPrimary.toUpperCase(), accent_secondary: f.accentSecondary.toUpperCase(), footer_text: f.footerText.trim(),
  }
  const data = { address: f.address.trim(), contact_name: f.contactName.trim(), contact_email: f.contactEmail.trim(), contact_phone: f.contactPhone.trim(), branding }
  if (!platform) return data
  Object.assign(branding, { signatory_name: f.signatoryName.trim(), signatory_title: f.signatoryTitle.trim(), id_prefix: f.idPrefix.trim().toUpperCase() })
  Object.assign(data, {
    title: f.title.trim(), plan: f.plan.trim(), max_students: Number(f.maxStudents) || 0, max_teachers: Number(f.maxTeachers) || 0,
    teachers_may_edit_rosters: f.teachersMayEditRosters ? 1 : 0,
  })
  if (creating) data.code = f.code.trim().toUpperCase().replace(/\s+/g, '-')
  return data
}

/** A class form: { title, grade, academicYear, teacher, teachers: 'a, b', isPractice } -> what `saveClass` sends. */
export function classPayload(f, name) {
  const list = (text) => text.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean)
  return {
    ...(name ? { name } : {}),
    title: f.title.trim(), grade: Number(f.grade) || 0, academic_year: f.academicYear.trim(),
    teacher: f.teacher.trim(), teachers: list(f.teachers), is_practice: f.isPractice ? 1 : 0,
  }
}

export function validateClassForm(f) {
  const errors = {}
  if (!f.title.trim()) errors.title = 'institutes.errors.classTitle'
  if (!f.teacher.trim()) errors.teacher = 'institutes.errors.classTeacher'
  if (f.grade !== '' && (!Number.isInteger(Number(f.grade)) || Number(f.grade) < 0 || Number(f.grade) > 12)) errors.grade = 'institutes.errors.grade'
  return errors
}

/** Why a student could not be added to a class: the server's reason code -> a message key. */
export const SKIP_REASONS = {
  unknown: 'institutes.skip.unknown',
  already_in_class: 'institutes.skip.alreadyInClass',
  not_a_student_here: 'institutes.skip.notAStudentHere',
  is_a_teacher_of_the_class: 'institutes.skip.isATeacher',
}

/** Split a pasted list of usernames or emails (commas, semicolons, spaces, new lines) into unique entries. */
export const splitPeople = (text) => [...new Set(text.split(/[\s,;]+/).map((s) => s.trim()).filter(Boolean))]

/** One CSV cell. A value that a spreadsheet would run as a formula (starts with = + - @ or a tab) gets a quote in front; quotes are doubled. */
export function csvCell(value) {
  let text = String(value ?? '')
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export const CREDENTIAL_COLUMNS = ['username', 'full_name', 'role', 'class', 'temporary_password']

/**
 * The credentials sheet the administrator downloads after an import: one row per NEW account with its one-time password. Built in the
 * browser from the server's answer; the server keeps nothing. A leading byte-order mark makes spreadsheets read Arabic names correctly.
 */
export function credentialsCsv(created) {
  const lines = [CREDENTIAL_COLUMNS.join(',')]
  for (const c of created) lines.push([c.username, c.fullName, c.role, c.class, c.temporaryPassword].map(csvCell).join(','))
  return `﻿${lines.join('\r\n')}\r\n`
}

export const IMPORT_TEMPLATE = 'full_name,role,username,email,existing_username,class\nAsha Verma,Student,,,,Grade 6A\nKhalid Al-Sayed,Teacher,,,,Grade 6A\n'

export const MAX_IMAGE_BYTES = 1024 * 1024

/** What is wrong with a chosen image file, as a message key, or '' when it is fine to send. The server checks the real content again. */
export function imageProblem(file) {
  if (!file) return 'institutes.image.choose'
  if (file.type !== 'image/png' && !/\.png$/i.test(file.name ?? '')) return 'institutes.image.notPng'
  if (file.size > MAX_IMAGE_BYTES) return 'institutes.image.tooLarge'
  return ''
}

/** The base64 text of a file (without the data: prefix). */
export const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
