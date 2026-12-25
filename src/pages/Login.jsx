
import { useState } from 'react'
import {
  ShieldCheck,
  User,
  Lock,
  Eye,
  EyeOff,
  Shield,
  AlertCircle,
  UserPlus,
  Mail,
  CheckCircle2
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'

export default function Login({ onLogin }) {
  const { localizeTree } = useLanguage()
  const [mode, setMode] = useState('login')

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const [registeredUser, setRegisteredUser] = useState(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  function changeMode(newMode) {
    setMode(newMode)
    setError('')
    setSuccess('')
  }

  function handleRegister(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!fullName.trim() || !username.trim() || !email.trim() || !password || !confirmPassword) {
      setError('Please complete all fields.')
      return
    }

    if (password.length < 6) {
      setError('Password must contain at least 6 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    if (registeredUser && registeredUser.username === username.trim()) {
      setError('This username is already registered.')
      return
    }

    // Temporary registration for frontend testing only
    setRegisteredUser({
      fullName: fullName.trim(),
      username: username.trim(),
      email: email.trim(),
      password
    })

    setUsername(username.trim())
    setPassword('')
    setConfirmPassword('')
    setSuccess('Account created successfully. Please sign in.')
    setMode('login')
  }

  function handleLogin(e) {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (!username.trim() || !password) {
      setError('Please enter your username and password.')
      return
    }

    if (!registeredUser) {
      setError('No account found. Please create an account first.')
      return
    }

    if (
      username.trim() !== registeredUser.username ||
      password !== registeredUser.password
    ) {
      setError('Invalid username or password.')
      return
    }

    onLogin({
      username: registeredUser.username,
      fullName: registeredUser.fullName,
      email: registeredUser.email,
    })
  }

  return localizeTree(
    <div className="login-page">

      <div className="login-background">
        <div className="login-circle circle-one" />
        <div className="login-circle circle-two" />
      </div>

      <div className="login-container">

        <div className="login-brand">
          <div className="login-logo">
            <ShieldCheck size={32} />
          </div>

          <h1>BackupGuard</h1>
          <p>BACKUP MONITORING SYSTEM</p>
        </div>

        <div className="login-card">

          <div className="login-heading">
            {mode === 'login' ? (
              <>
                <h2>Welcome Back</h2>
                <p>Sign in to access your backup monitoring dashboard.</p>
              </>
            ) : (
              <>
                <h2>Create Account</h2>
                <p>Register an account to access BackupGuard.</p>
              </>
            )}
          </div>

          {mode === 'login' ? (

            <form onSubmit={handleLogin}>

              <div className="login-field">
                <label htmlFor="username">Username</label>

                <div className="login-input">
                  <User size={19} />
                  <input
                    id="username"
                    type="text"
                    placeholder="Enter your username"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    autoComplete="username"
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="password">Password</label>

                <div className="login-input">
                  <Lock size={19} />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter your password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                  />

                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="login-error">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}

              {success && (
                <div className="login-success">
                  <CheckCircle2 size={18} />
                  <span>{success}</span>
                </div>
              )}

              <button type="submit" className="login-submit">
                Sign In
                <ShieldCheck size={19} />
              </button>

              <div className="register-prompt">
                Don't have an account?
                <button type="button" onClick={() => changeMode('register')}>
                  Create an account
                </button>
              </div>

            </form>

          ) : (

            <form onSubmit={handleRegister}>

              <div className="login-field">
                <label htmlFor="fullName">Full Name</label>
                <div className="login-input">
                  <User size={19} />
                  <input
                    id="fullName"
                    type="text"
                    placeholder="Enter your full name"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="email">Email Address</label>
                <div className="login-input">
                  <Mail size={19} />
                  <input
                    id="email"
                    type="email"
                    placeholder="Enter your email"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="registerUsername">Username</label>
                <div className="login-input">
                  <User size={19} />
                  <input
                    id="registerUsername"
                    type="text"
                    placeholder="Create a username"
                    value={username}
                    onChange={e => setUsername(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="registerPassword">Password</label>
                <div className="login-input">
                  <Lock size={19} />
                  <input
                    id="registerPassword"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Create a password (at least 6 characters)"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="login-field">
                <label htmlFor="confirmPassword">Confirm Password</label>
                <div className="login-input">
                  <Lock size={19} />
                  <input
                    id="confirmPassword"
                    type={showConfirmPassword ? 'text' : 'password'}
                    placeholder="Confirm your password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="login-error">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}

              <button type="submit" className="login-submit">
                Create Account
                <UserPlus size={19} />
              </button>

              <div className="register-prompt">
                Already have an account?
                <button type="button" onClick={() => changeMode('login')}>
                  Sign In
                </button>
              </div>

            </form>
          )}

          <div className="login-security">
            <div className="security-icon">
              <Shield size={21} />
            </div>
            <div>
              <strong>Secure Network Access</strong>
              <p>Access is restricted to authorized company IP addresses.</p>
            </div>
          </div>

        </div>

        <div className="login-footer">
          <p>AUTHORIZED PERSONNEL ONLY</p>
          <span>Southland Rubber</span>
          <span>© 2026 BackupGuard</span>
        </div>

      </div>
    </div>
  )
}
