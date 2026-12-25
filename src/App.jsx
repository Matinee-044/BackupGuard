
import { useState } from 'react'
import Dashboard from './pages/Dashboard'
import Welcome from './pages/Welcome'

export default function App() {
  const [entered, setEntered] = useState(() => {
    try {
      return sessionStorage.getItem('backupguard_entered') === 'true'
    } catch {
      return false
    }
  })

  function handleEnter() {
    try {
      sessionStorage.setItem('backupguard_entered', 'true')
    } catch {
      // The app can still be used when browser storage is unavailable.
    }
    setEntered(true)
  }

  function handleSignOut() {
    try {
      sessionStorage.removeItem('backupguard_entered')
      sessionStorage.removeItem('backupguard_active_menu')
    } catch {
      // Ignore storage restrictions and complete sign-out in memory.
    }
    setEntered(false)
  }

  const authenticatedUser = {
    username: 'demo',
    fullName: 'BackupGuard User',
    email: ''
  }

  if (!entered) {
    return <Welcome onEnter={handleEnter} />
  }

  return (
    <Dashboard
      account={authenticatedUser}
      onSignOut={handleSignOut}
    />
  )
}
