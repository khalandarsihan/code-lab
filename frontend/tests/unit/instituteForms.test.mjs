import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canAdministerInstitute, canManageInstitutes, decide } from '../../src/auth/routing.js'
import { classPayload, emptyInstituteForm, payloadFromForm, splitPeople, validateClassForm, validateInstituteForm } from '../../src/institutes/forms.js'

const filled = (over = {}) => ({ ...emptyInstituteForm(), code: 'afwan', title: 'Afwan School', signatoryName: 'A. Principal', ...over })

test('a new institute needs a name and a valid code; colours and limits are checked', () => {
  assert.deepEqual(validateInstituteForm(filled(), { creating: true, platform: true }), {})
  assert.equal(validateInstituteForm(filled({ title: ' ' }), { creating: true, platform: true }).title, 'institutes.errors.title')
  assert.equal(validateInstituteForm(filled({ code: 'x' }), { creating: true, platform: true }).code, 'institutes.errors.code')
  assert.equal(validateInstituteForm(filled({ code: 'bad_code!' }), { creating: true, platform: true }).code, 'institutes.errors.code')
  assert.equal(validateInstituteForm(filled({ accentPrimary: 'purple' }), { platform: true }).accentPrimary, 'institutes.errors.colour')
  assert.equal(validateInstituteForm(filled({ maxStudents: -1 }), { platform: true }).maxStudents, 'institutes.errors.limit')
  assert.equal(validateInstituteForm(filled({ contactEmail: 'nope' }), {}).contactEmail, 'institutes.errors.email')
  assert.equal(validateInstituteForm(filled({ idPrefix: 'TOOLONG' }), { platform: true }).idPrefix, 'institutes.errors.prefix')
})

test('the code is normalised the way the server does it', () => {
  assert.equal(payloadFromForm(filled({ code: ' my school ' }), { creating: true, platform: true }).code, 'MY-SCHOOL')
})

test('an institute admin sends only the fields they may change', () => {
  const data = payloadFromForm(filled({ address: '1 Main Road' }), { platform: false })
  assert.equal(data.address, '1 Main Road')
  for (const key of ['title', 'code', 'plan', 'max_students', 'max_teachers', 'teachers_may_edit_rosters']) assert.equal(key in data, false, key)
  for (const key of ['signatory_name', 'signatory_title', 'id_prefix']) assert.equal(key in data.branding, false, key)
})

test('the platform admin sends everything, including the signatory', () => {
  const data = payloadFromForm(filled({ idPrefix: 'af', teachersMayEditRosters: true, maxStudents: '40' }), { creating: true, platform: true })
  assert.equal(data.branding.signatory_name, 'A. Principal')
  assert.equal(data.branding.id_prefix, 'AF')
  assert.equal(data.max_students, 40)
  assert.equal(data.teachers_may_edit_rosters, 1)
})

test('a class form turns a typed list of co-teachers into a list', () => {
  const f = { title: ' 6A ', grade: '6', academicYear: '2026-27', teacher: ' t1 ', teachers: 't2, t3;\n t4', isPractice: true }
  assert.deepEqual(classPayload(f, 'CLASS-1'), { name: 'CLASS-1', title: '6A', grade: 6, academic_year: '2026-27', teacher: 't1', teachers: ['t2', 't3', 't4'], is_practice: 1 })
  assert.deepEqual(validateClassForm({ ...f, title: '', teacher: '' }), { title: 'institutes.errors.classTitle', teacher: 'institutes.errors.classTeacher' })
  assert.equal(validateClassForm({ ...f, grade: '13' }).grade, 'institutes.errors.grade')
})

test('a pasted list of people is split and de-duplicated', () => {
  assert.deepEqual(splitPeople('st_asha, st_ravi\nst_asha; asha@x.test  '), ['st_asha', 'st_ravi', 'asha@x.test'])
  assert.deepEqual(splitPeople('  '), [])
})

test('the institute pages are for the right people only', () => {
  const platform = { role: 'admin', platformAdmin: true, institute: null, local: false }
  const instituteAdmin = { role: 'admin', platformAdmin: false, institute: { name: 'A' }, local: false }
  const teacher = { role: 'teacher', platformAdmin: false, institute: { name: 'A' }, local: false }
  assert.equal(canManageInstitutes(platform), true)
  assert.equal(canManageInstitutes(instituteAdmin), false)
  assert.equal(canAdministerInstitute(instituteAdmin), true)
  assert.equal(canAdministerInstitute(platform), false) // no institute open yet: they pick one on the platform page first
  const at = (session, pathname) => decide({ status: 'authed', session, pathname })
  assert.equal(at(platform, '/admin/institutes').action, 'allow')
  assert.equal(at(instituteAdmin, '/admin/institutes').action, 'redirect')
  assert.equal(at(instituteAdmin, '/admin/institute').action, 'allow')
  assert.equal(at(teacher, '/admin/institute').action, 'redirect')
  assert.equal(at(teacher, '/admin/institutes').action, 'redirect')
  assert.equal(at(instituteAdmin, '/admin/certificates').action, 'allow')
})

import { credentialsCsv, csvCell } from '../../src/institutes/forms.js'

test('the credentials sheet has one row per new account, safe for spreadsheets, with Arabic names intact', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"')
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell('عائشة'), 'عائشة')
  const csv = credentialsCsv([
    { username: 'st_asha', fullName: 'Asha Verma', role: 'Student', class: 'Grade 6A', temporaryPassword: 'Abc23xyz45Qw' },
    { username: 'st_student', fullName: 'عائشة الأحمد', role: 'Student', class: '', temporaryPassword: '-dash+23Aa' },
  ])
  assert.ok(csv.startsWith('﻿username,full_name,role,class,temporary_password\r\n'))
  assert.ok(csv.includes('st_asha,Asha Verma,Student,Grade 6A,Abc23xyz45Qw\r\n'))
  assert.ok(csv.includes("st_student,عائشة الأحمد,Student,,'-dash+23Aa\r\n"))
})

test('a person with a temporary password can reach only the change-password page', () => {
  const fresh = { role: 'student', mustChangePassword: true, local: false }
  const at = (session, pathname) => decide({ status: 'authed', session, pathname })
  assert.deepEqual(at(fresh, '/home'), { action: 'redirect', to: '/change-password' })
  assert.deepEqual(at(fresh, '/teacher'), { action: 'redirect', to: '/change-password' })
  assert.deepEqual(at(fresh, '/login'), { action: 'redirect', to: '/change-password' })
  assert.deepEqual(at(fresh, '/change-password'), { action: 'allow' })
  const done = { role: 'student', mustChangePassword: false, local: false }
  assert.deepEqual(at(done, '/change-password'), { action: 'redirect', to: '/home' })
  assert.deepEqual(at(done, '/home'), { action: 'allow' })
})
