import { Navigate, Route, Routes } from 'react-router-dom'
import RequireAuth from './auth/RequireAuth.jsx'
import LabPage from './components/LabPage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import NotFound from './pages/NotFound.jsx'
import TeacherPage from './pages/TeacherPage.jsx'

// Everything sits inside the route guard (auth/RequireAuth.jsx): it sends guests to /login,
// signed-in people to their own home, and keeps students out of the teacher area.
export default function App() {
  return (
    <Routes>
      <Route element={<RequireAuth />}>
        <Route path="/" element={null} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/teacher" element={<TeacherPage />} />
        <Route path="/lesson" element={<LabPage />} />
        <Route path="/lesson/:lessonId" element={<LabPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
