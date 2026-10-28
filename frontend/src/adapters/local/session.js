// Local / demo mode has no accounts: everyone is the same demo learner and nothing needs a login.
const DEMO = { user: 'local', fullName: 'Demo learner', roles: [], role: 'student', image: null, language: null, local: true, platformAdmin: false, institute: null, institutes: [], mustChangePassword: false }

export const getSession = async () => DEMO
export const clearSession = () => {}
export const login = async () => DEMO
export const logout = async () => {}

export const mode = 'local'
export const links = { desk: null, passwordReset: null, siteHome: '#/home' }
export const onSessionLost = () => () => {}
export const saveLanguage = async () => {} // the browser's own copy (localStorage) is all the demo has
export const changePassword = async () => DEMO // no accounts in demo mode
export const switchInstitute = async () => DEMO // no institutes in demo mode
