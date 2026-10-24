import test from 'node:test'
import assert from 'node:assert/strict'
import { decide, isTeacherArea, loginPathFor, roleHome, safeNext } from '../../src/auth/routing.js'
import { loginErrorMessage, validateLogin } from '../../src/auth/loginErrors.js'

const student = { role: 'student', local: false }
const teacher = { role: 'teacher', local: false }
const admin = { role: 'admin', local: false }
const demo = { role: 'student', local: true }

// ---- role redirects ---------------------------------------------------------------------------
test('students land on /home, teachers and admins on /teacher', () => {
  assert.equal(roleHome('student'), '/home')
  assert.equal(roleHome('teacher'), '/teacher')
  assert.equal(roleHome('admin'), '/teacher')
  assert.equal(roleHome(undefined), '/home')
})

test('after signing in everyone is sent to their own home', () => {
  for (const [session, to] of [[student, '/home'], [teacher, '/teacher'], [admin, '/teacher']]) {
    assert.deepEqual(decide({ status: 'authed', session, pathname: '/login' }), { action: 'redirect', to })
    assert.deepEqual(decide({ status: 'authed', session, pathname: '/' }), { action: 'redirect', to })
  }
})

test('after signing in the visitor returns to where they were going', () => {
  const search = `?next=${encodeURIComponent('/course/python-basics/lesson/py-loops')}`
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/login', search }), {
    action: 'redirect',
    to: '/course/python-basics/lesson/py-loops',
  })
})

test('a teacher is not bounced to a student page they asked for, and a student cannot enter the teacher area', () => {
  assert.deepEqual(decide({ status: 'authed', session: teacher, pathname: '/login', search: '?next=%2Fcourses' }), { action: 'redirect', to: '/courses' })
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/teacher' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/teacher/class/1' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: teacher, pathname: '/teacher' }), { action: 'allow' })
  assert.deepEqual(decide({ status: 'authed', session: admin, pathname: '/teacher' }), { action: 'allow' })
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/home' }), { action: 'allow' })
})

// ---- the guard ---------------------------------------------------------------------------------
test('guests are sent to /login and may open only /login', () => {
  assert.deepEqual(decide({ status: 'guest', session: null, pathname: '/home' }), { action: 'redirect', to: `/login?next=${encodeURIComponent('/home')}` })
  assert.deepEqual(decide({ status: 'guest', session: null, pathname: '/teacher' }), { action: 'redirect', to: `/login?next=${encodeURIComponent('/teacher')}` })
  assert.deepEqual(decide({ status: 'guest', session: null, pathname: '/login' }), { action: 'allow' })
})

test('the page a guest wanted is remembered, with its query string', () => {
  assert.equal(loginPathFor('/courses', '?q=sql'), `/login?next=${encodeURIComponent('/courses?q=sql')}`)
  assert.equal(loginPathFor('/', ''), '/login') // nothing worth coming back to
})

test('the guard waits while it does not know yet, and shows errors instead of guessing', () => {
  assert.deepEqual(decide({ status: 'loading', session: null, pathname: '/home' }), { action: 'wait' })
  assert.deepEqual(decide({ status: 'error', session: null, pathname: '/home' }), { action: 'error' })
  assert.deepEqual(decide({ status: 'denied', session: null, pathname: '/home' }), { action: 'denied' })
})

test('local demo mode needs no login and has no teacher area', () => {
  assert.deepEqual(decide({ status: 'authed', session: demo, pathname: '/login' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: demo, pathname: '/' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: demo, pathname: '/teacher' }), { action: 'redirect', to: '/home' })
  assert.deepEqual(decide({ status: 'authed', session: demo, pathname: '/courses' }), { action: 'allow' })
})

test('only paths inside the app can be returned to', () => {
  assert.equal(safeNext('/home'), '/home')
  assert.equal(safeNext('/course/x?y=1'), '/course/x?y=1')
  for (const bad of ['//evil.example', 'https://evil.example', 'javascript:alert(1)', '/\\evil', '/login', '/login?next=/home', '', null, undefined, 'home', '/javascript:alert(1)']) {
    assert.equal(safeNext(bad), null, String(bad))
  }
  assert.deepEqual(decide({ status: 'authed', session: student, pathname: '/login', search: '?next=%2F%2Fevil.example' }), { action: 'redirect', to: '/home' })
})

test('teacher area detection', () => {
  assert.ok(isTeacherArea('/teacher'))
  assert.ok(isTeacherArea('/teacher/x'))
  assert.ok(!isTeacherArea('/teachers'))
  assert.ok(!isTeacherArea('/home'))
})

// ---- login errors -------------------------------------------------------------------------------
const apiError = (kind, status, message = '') => Object.assign(new Error(message), { kind, status })

test('the form is checked before anything is sent', () => {
  assert.deepEqual(validateLogin({ usr: 'ann@x.test', pwd: 'secret' }), {})
  assert.deepEqual(validateLogin({ usr: '  ', pwd: '' }), { usr: 'Enter your email or username.', pwd: 'Enter your password.' })
  assert.deepEqual(validateLogin({ usr: 'ann', pwd: '' }), { pwd: 'Enter your password.' })
})

test('wrong details give one clear message, however Frappe words it', () => {
  for (const message of ['Invalid login credentials', 'Incorrect User or Password', '', 'Login failed']) {
    assert.match(loginErrorMessage(apiError('auth', 401, message)), /isn't right/, message)
  }
})

test('offline, rate limit and server problems each get their own message', () => {
  assert.match(loginErrorMessage(apiError('network', 0, 'You seem to be offline.')), /internet connection/)
  assert.match(loginErrorMessage(apiError('retry', 429, 'x')), /Too many tries/)
  assert.match(loginErrorMessage(apiError('retry', 503, 'x')), /server had a problem/)
  assert.match(loginErrorMessage(apiError('retry', 500, 'x')), /server had a problem/)
})

test('locked and switched-off accounts are explained', () => {
  assert.match(loginErrorMessage(apiError('auth', 401, 'Your account has been locked and will resume after 300 seconds')), /locked and will resume after 300 seconds\. Ask your teacher/)
  assert.match(loginErrorMessage(apiError('auth', 401, 'User disabled or missing')), /switched off/)
})

test('other plain sentences from the server are passed on, a stale page is explained', () => {
  assert.equal(loginErrorMessage(apiError('auth', 401, 'Login not allowed at this time')), 'Login not allowed at this time')
  assert.match(loginErrorMessage(apiError('permanent', 400, 'Invalid Request')), /out of date/)
  assert.match(loginErrorMessage(apiError('permanent', 403, 'x')), /can't sign in/)
  assert.match(loginErrorMessage(apiError('permanent', 403, 'This account uses two-step verification. Ask')), /two-step/)
})

test('no error, no message', () => {
  assert.equal(loginErrorMessage(null), null)
})
