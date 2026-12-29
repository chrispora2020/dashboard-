import { useEffect, useState } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import ApiDashboard from './components/ApiDashboard'
import CouncilAssignments from './components/CouncilAssignments'
import Dashboard from './components/Dashboard'
import Metas from './components/Metas'
import ImportacionConversos from './components/ImportacionConversos'
import Login from './components/Login'
import MeetingMinutes from './components/MeetingMinutes'
import Navbar from './components/Navbar'
import SpeakersPlanView from './components/SpeakersPlanView'
import StakeMessagesPlan from './components/StakeMessagesPlan'
import Upload from './components/Upload'

const LOCAL_USER_KEY = 'user'
const SESSION_ROLE_KEY = 'dashboard_role'
const SESSION_NAME_KEY = 'dashboard_role_name'
const ROLE_CONSEJO = 'consejo'
const ROLE_PRESIDENCIA = 'presidencia'
const ALLOWED_ROLES = [ROLE_CONSEJO, ROLE_PRESIDENCIA]

function resolveStoredUser() {
  const storedRole = localStorage.getItem(SESSION_ROLE_KEY)
  const storedName = localStorage.getItem(SESSION_NAME_KEY)
  const storedUser = localStorage.getItem(LOCAL_USER_KEY)

  if (!storedRole || !ALLOWED_ROLES.includes(storedRole)) {
    return null
  }

  try {
    const parsedUser = JSON.parse(storedUser)
    if (storedRole === ROLE_PRESIDENCIA &&
        (!parsedUser?.session?.token || !(parsedUser.session.exp * 1000 > Date.now()))) {
      return null
    }

    if (parsedUser?.name || parsedUser?.email || parsedUser?.role) {
      return {
        ...parsedUser,
        role: storedRole,
        name: storedName || parsedUser?.name || (storedRole === ROLE_PRESIDENCIA ? 'Presidencia' : 'Consejo')
      }
    }
  } catch (error) {
    console.error('No fue posible leer el usuario guardado, se reiniciará la sesión.', error)
  }

  if (storedRole === ROLE_PRESIDENCIA) return null
  return {
    role: storedRole,
    name: storedName || (storedRole === ROLE_PRESIDENCIA ? 'Presidencia' : 'Consejo'),
    email: `${storedRole}@dashboard.local`
  }
}

export default function App() {
  const [user, setUser] = useState(null)

  useEffect(() => {
    setUser(resolveStoredUser())
  }, [])

  function handleLogin(loggedUser) {
    const role = loggedUser?.role

    if (!ALLOWED_ROLES.includes(role)) {
      return
    }

    const normalizedUser = {
      ...loggedUser,
      role,
      name: loggedUser?.name || (role === ROLE_PRESIDENCIA ? 'Presidencia' : 'Consejo'),
      email: loggedUser?.email || `${role}@dashboard.local`
    }

    localStorage.setItem(LOCAL_USER_KEY, JSON.stringify(normalizedUser))
    localStorage.setItem(SESSION_ROLE_KEY, role)
    localStorage.setItem(SESSION_NAME_KEY, normalizedUser.name)
    setUser(normalizedUser)
  }

  function handleLogout() {
    localStorage.removeItem(LOCAL_USER_KEY)
    localStorage.removeItem(SESSION_ROLE_KEY)
    localStorage.removeItem(SESSION_NAME_KEY)
    setUser(null)
  }

  if (!user) {
    return <Login onLogin={handleLogin} />
  }

  const canManageLists = user.role === ROLE_PRESIDENCIA

  return (
    <HashRouter>
      <div className="app-shell">
        <Navbar
          user={user}
          onLogout={handleLogout}
          canManageLists={canManageLists}
          isPresidencia={canManageLists}
        />

        <main className="app-content">
        <Routes>
          <Route path="/" element={<Dashboard token={canManageLists ? user.session?.token : null} />} />
          <Route path="/metas" element={canManageLists ? <Metas token={user.session?.token} onExpired={handleLogout} /> : <Navigate to="/" replace />} />
          <Route
            path="/upload"
            element={canManageLists ? <Upload /> : <Navigate to="/" replace />}
          />
          <Route
            path="/conversos"
            element={canManageLists ? <ImportacionConversos token={user.session?.token} /> : <Navigate to="/" replace />}
          />
          <Route
            path="/dashboard-api"
            element={canManageLists ? <ApiDashboard /> : <Navigate to="/" replace />}
          />
          <Route
            path="/mensajes-estaca"
            element={<Navigate to="/mensajes/ver" replace />}
          />
          <Route
            path="/mensajes/ver"
            element={<SpeakersPlanView />}
          />
          <Route
            path="/mensajes/editar"
            element={canManageLists ? <StakeMessagesPlan canEdit /> : <Navigate to="/mensajes/ver" replace />}
          />
          <Route
            path="/sumo-consejo"
            element={<Navigate to="/asignaciones/sumo-consejo" replace />}
          />
          <Route
            path="/asignaciones/ver"
            element={<Navigate to="/asignaciones/sumo-consejo" replace />}
          />
          <Route
            path="/asignaciones/sumo-consejo"
            element={<CouncilAssignments key="council-view" canEdit={false} viewSection="high-council" />}
          />
          <Route
            path="/asignaciones/comites"
            element={<CouncilAssignments key="committees-view" canEdit={false} viewSection="committees" />}
          />
          <Route
            path="/asignaciones/editar"
            element={canManageLists ? <CouncilAssignments key="council-editor" canEdit /> : <Navigate to="/asignaciones/ver" replace />}
          />
          <Route
            path="/actas/presidencia"
            element={canManageLists ? <MeetingMinutes canEdit category="presidencia" /> : <Navigate to="/" replace />}
          />
          <Route
            path="/actas/consejo"
            element={<MeetingMinutes canEdit={canManageLists} category="consejo" />}
          />
          {/* Compatibilidad rutas viejas */}
          <Route
            path="/actas/ver"
            element={<Navigate to="/actas/consejo" replace />}
          />
          <Route
            path="/actas/editar"
            element={<Navigate to={canManageLists ? '/actas/consejo' : '/actas/consejo'} replace />}
          />
          <Route path="/plan-discursos" element={<Navigate to="/mensajes/ver" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </main>
      </div>
    </HashRouter>
  )
}
