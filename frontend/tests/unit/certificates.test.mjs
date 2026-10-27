import test from 'node:test'
import assert from 'node:assert/strict'
import { canManageCertificates, decide, isManagerArea, isPublicPath, roleHome } from '../../src/auth/routing.js'
import { bulkTargets, canDownloadZip, cleanFilters, looksLikeCertificateId, markText, STATUS_TONE } from '../../src/certificates/certificateStatus.js'

const student = { role: 'student', roles: ['Code Lab Student'], local: false }
const teacher = { role: 'teacher', roles: ['Code Lab Teacher'], local: false }
const admin = { role: 'admin', roles: ['System Manager'], local: false }
const manager = { role: 'manager', roles: ['Code Lab Certificate Manager'], local: false }
const teacherManager = { role: 'teacher', roles: ['Code Lab Teacher', 'Code Lab Certificate Manager'], local: false }
const demo = { role: 'student', roles: [], local: true }

// ---- who may open the admin page --------------------------------------------------------------
test('admins and certificate managers manage certificates; students, teachers and the demo do not', () => {
  assert.equal(canManageCertificates(admin), true)
  assert.equal(canManageCertificates(manager), true)
  assert.equal(canManageCertificates(teacherManager), true)
  assert.equal(canManageCertificates(student), false)
  assert.equal(canManageCertificates(teacher), false)
  assert.equal(canManageCertificates(demo), false)
  assert.equal(canManageCertificates(null), false)
})

test('the admin area is closed to everyone else and open to managers', () => {
  assert.equal(isManagerArea('/admin/certificates'), true)
  assert.equal(isManagerArea('/administrator'), false)
  assert.deepEqual(decide({ status: 'authed', session: admin, pathname: '/admin/certificates' }), { action: 'allow' })
  assert.deepEqual(decide({ status: 'authed', session: manager, pathname: '/admin/certificates' }), { action: 'allow' })
  assert.deepEqual(decide({ status: 'authed', session: teacherManager, pathname: '/admin/certificates' }), { action: 'allow' })
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/admin/certificates' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: teacher, pathname: '/admin/certificates' }), { action: 'redirect', to: '/teacher' })
  assert.deepEqual(decide({ status: 'authed', session: demo, pathname: '/admin/certificates' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'guest', pathname: '/admin/certificates' }), { action: 'redirect', to: '/login?next=%2Fadmin%2Fcertificates' })
})

test('a manager lands on the certificates page and cannot enter the teacher area', () => {
  assert.equal(roleHome('manager'), '/admin/certificates')
  assert.deepEqual(decide({ status: 'authed', session: manager, pathname: '/login' }), { action: 'redirect', to: '/admin/certificates' })
  assert.deepEqual(decide({ status: 'authed', session: manager, pathname: '/teacher' }), { action: 'redirect', to: '/admin/certificates' })
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/teacher' }), { action: 'redirect', to: '/home' })
  // existing roles keep their homes
  assert.equal(roleHome('student'), '/home')
  assert.equal(roleHome('teacher'), '/teacher')
  assert.equal(roleHome('admin'), '/teacher')
})

test('the verification page is public', () => {
  assert.equal(isPublicPath('/verify/CL-2026-000123-K7QM'), true)
  assert.equal(isPublicPath('/home'), false)
})

// ---- the admin table's pure parts -------------------------------------------------------------
const rows = [
  { name: 'a', status: 'Draft' },
  { name: 'b', status: 'Approved' },
  { name: 'c', status: 'Revoked' },
  { name: 'd', status: 'Draft' },
]

test('bulk actions apply to the right rows: Drafts are approved, Approved ones are emailed, Revoked ones are left alone', () => {
  const all = bulkTargets(rows, new Set(['a', 'b', 'c', 'd']))
  assert.deepEqual(all, { approve: ['a', 'd'], email: ['b'], count: 4 })
  assert.deepEqual(bulkTargets(rows, new Set(['c'])), { approve: [], email: [], count: 1 })
  assert.deepEqual(bulkTargets(rows, new Set()), { approve: [], email: [], count: 0 })
  assert.deepEqual(bulkTargets(rows, new Set(['zzz'])), { approve: [], email: [], count: 0 }) // a row that is not on this page is not acted on
})

test('the ZIP needs a class', () => {
  assert.equal(canDownloadZip({ className: '' }), false)
  assert.equal(canDownloadZip({ className: 'CLASS-00001' }), true)
})

test('only the filters that are set are sent', () => {
  assert.deepEqual(cleanFilters({ organisation: '', className: 'C1', course: '', status: 'Draft', search: '' }), { className: 'C1', status: 'Draft' })
})

test('status badges and marks', () => {
  assert.deepEqual(STATUS_TONE, { Draft: 'warning', Approved: 'success', Revoked: 'danger' })
  assert.equal(markText({ marksObtained: 46, marksTotal: 50, percentage: 92 }, (n) => String(n), (n) => `${n}%`), '46 / 50 (92%)')
})

test('what an ID looks like (the server alone decides whether it is genuine)', () => {
  assert.equal(looksLikeCertificateId('CL-2026-000123-K7QM'), true)
  assert.equal(looksLikeCertificateId(' cl-2026-000123-k7qm '), true)
  for (const bad of ['', 'CL-2026-000123', 'CL-2026-000123-K7Q0', '<script>', null, 5]) assert.equal(looksLikeCertificateId(bad), false, String(bad))
})
