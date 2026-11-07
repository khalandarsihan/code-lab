import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import RequireAuth from './auth/RequireAuth.jsx'
import AppShell from './layout/AppShell.jsx'
import CoursePage from './pages/CoursePage.jsx'
import PathPage from './pages/PathPage.jsx'
import CoursesPage from './pages/CoursesPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LessonRedirect from './pages/LessonRedirect.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFound from './pages/NotFound.jsx'
import Spinner from './ui/Spinner.jsx'

// The lab (editors, Pyodide, SQL) and the teacher pages are only loaded when someone opens them.
const LabPage = lazy(() => import('./components/LabPage.jsx'))
const PlaygroundPage = lazy(() => import('./pages/PlaygroundPage.jsx'))
const ParentTipsPage = lazy(() => import('./pages/ParentTipsPage.jsx'))
const TeacherPage = lazy(() => import('./pages/TeacherPage.jsx'))
const TestsListPage = lazy(() => import('./teacher/TestsListPage.jsx'))
const TestBuilderPage = lazy(() => import('./teacher/TestBuilderPage.jsx'))
const TestResultsPage = lazy(() => import('./teacher/TestResultsPage.jsx'))
const TestPreviewPage = lazy(() => import('./teacher/TestPreviewPage.jsx'))
const HeatmapPage = lazy(() => import('./teacher/HeatmapPage.jsx'))
const ChallengesPage = lazy(() => import('./teacher/ChallengesPage.jsx'))
const CertificatesPage = lazy(() => import('./certificates/CertificatesPage.jsx'))
const AdminCertificatesPage = lazy(() => import('./certificates/AdminCertificatesPage.jsx'))
const ClassCertificatesPage = lazy(() => import('./certificates/ClassCertificatesPage.jsx'))
const ChangePasswordPage = lazy(() => import('./pages/ChangePasswordPage.jsx'))
const InstitutesPage = lazy(() => import('./institutes/InstitutesPage.jsx'))
const InstituteAdminPage = lazy(() => import('./institutes/InstituteAdminPage.jsx'))
const ClassPage = lazy(() => import('./institutes/ClassPage.jsx'))
const VerifyPage = lazy(() => import('./certificates/VerifyPage.jsx'))
const TestIntroPage = lazy(() => import('./tests/TestIntroPage.jsx'))
const TestResultPage = lazy(() => import('./tests/TestResultPage.jsx'))
const TestSessionPage = lazy(() => import('./tests/TestSessionPage.jsx'))

const loading = (
  <div className="ds-app auth-fullpage"><p role="status" className="auth-wait"><Spinner size={22} /> Loading…</p></div>
)

// Everything sits inside the route guard (auth/RequireAuth.jsx): it sends guests to /login,
// signed-in people to their own home, and keeps students out of the teacher area.
//
//   /login   /home   /courses   /playground (free SQL practice)   /course/:slug   /path/:path   /course/:slug/lesson/:lessonId   /teacher
//   /test/:testId (intro)   /test/:testId/take (the timed test)   /test/:testId/result
//   /certificates (a student's own)   /teacher/class/:classId/certificates (read only)   /admin/certificates (managers)
//   /teacher/class/:classId (the class page: roster, progress, tests)   /admin/institutes (platform admin)   /admin/institute (institute admin)
//   /verify/:certificateId  PUBLIC: no sign-in, so it sits outside the guard
//   /lesson/:id  (the old address)  ->  redirects to the course route
export default function App() {
  return (
    <Suspense fallback={loading}>
      <Routes>
        <Route path="/verify/:certificateId" element={<VerifyPage />} />
        <Route element={<RequireAuth />}>
          <Route path="/" element={null} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route path="/course/:slug/lesson/:lessonId" element={<LabPage />} />
          <Route path="/course/:slug/lesson/:lessonId/parent-tips" element={<ParentTipsPage />} />
          <Route path="/test/:testId/take" element={<TestSessionPage />} />
          <Route path="/teacher/tests/:testId/preview" element={<TestPreviewPage />} />
          <Route path="/lesson" element={<LessonRedirect />} />
          <Route path="/lesson/:lessonId" element={<LessonRedirect />} />
          <Route element={<AppShell />}>
            <Route path="/home" element={<HomePage />} />
            <Route path="/courses" element={<CoursesPage />} />
            <Route path="/playground" element={<PlaygroundPage />} />
            <Route path="/course/:slug" element={<CoursePage />} />
            <Route path="/path/:path" element={<PathPage />} />
            <Route path="/test/:testId" element={<TestIntroPage />} />
            <Route path="/test/:testId/result" element={<TestResultPage />} />
            <Route path="/teacher" element={<TeacherPage />} />
            <Route path="/teacher/class/:classId" element={<ClassPage />} />
            <Route path="/teacher/class/:classId/heatmap" element={<HeatmapPage />} />
            <Route path="/teacher/class/:classId/challenges" element={<ChallengesPage />} />
            <Route path="/teacher/class/:classId/certificates" element={<ClassCertificatesPage />} />
            <Route path="/certificates" element={<CertificatesPage />} />
            <Route path="/admin/certificates" element={<AdminCertificatesPage />} />
            <Route path="/admin/institutes" element={<InstitutesPage />} />
            <Route path="/admin/institute" element={<InstituteAdminPage />} />
            <Route path="/teacher/tests" element={<TestsListPage />} />
            <Route path="/teacher/tests/new" element={<TestBuilderPage />} />
            <Route path="/teacher/tests/:testId/edit" element={<TestBuilderPage />} />
            <Route path="/teacher/tests/:testId/results" element={<TestResultsPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Route>
      </Routes>
    </Suspense>
  )
}
