
import { useState } from 'react'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'

export default function App() {
  const [authenticatedUser, setAuthenticatedUser] = useState(null)

  // โหมดทดลองสำหรับออกแบบ Frontend
  // ยังไม่ตรวจสอบ Session จาก Backend

  if (!authenticatedUser) {
    return (
      <Login onLogin={setAuthenticatedUser} />
    )
  }

  return (
    <Dashboard
      account={authenticatedUser}
      onSignOut={() => setAuthenticatedUser(null)}
    />
  )
}
