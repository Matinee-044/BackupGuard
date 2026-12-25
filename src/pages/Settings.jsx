import { useEffect, useState } from 'react'
import {
  User,
  Bell,
  ShieldCheck,
  Save,
  Mail,
  Lock,
  Server,
  Info,
  Clock3,
  Globe,
  CalendarDays,
  MonitorCog,
  HardDrive,
  Database,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'

const STORAGE_KEY_PREFIX = 'backupGuard.settings'

function getStorageKey(username) {
  const accountKey = username?.trim()
    ? encodeURIComponent(username.trim())
    : 'current-account'

  return `${STORAGE_KEY_PREFIX}.${accountKey}`
}

function createDefaultSettings(account) {
  return {
    displayName: account?.fullName?.trim() || '',
    notifications: {
      enabled: false,
      backupSuccess: false,
      backupWarning: false,
      backupFailed: false,
    },
    storageError: '',
  }
}

function isValidSettings(value) {
  return (
    value &&
    typeof value.displayName === 'string' &&
    value.notifications &&
    typeof value.notifications.enabled === 'boolean' &&
    typeof value.notifications.backupSuccess === 'boolean' &&
    typeof value.notifications.backupWarning === 'boolean' &&
    typeof value.notifications.backupFailed === 'boolean'
  )
}

function loadSettings(account) {
  const defaultSettings = createDefaultSettings(account)

  try {
    const storedSettings = window.localStorage.getItem(
      getStorageKey(account?.username)
    )

    if (storedSettings === null) {
      return defaultSettings
    }

    const parsedSettings = JSON.parse(storedSettings)

    if (!isValidSettings(parsedSettings)) {
      throw new Error('Stored settings have an invalid format.')
    }

    return {
      ...defaultSettings,
      ...parsedSettings,
      storageError: '',
    }
  } catch (error) {
    console.error('Unable to load account settings.', error)
    return {
      ...defaultSettings,
      storageError:
        'Saved settings could not be loaded. Review the values and save again.',
    }
  }
}

export default function Settings({ account }) {
  const { localizeTree, language, changeLanguage } = useLanguage()
  const [settings, setSettings] = useState(() => loadSettings(account))
  const [general, setGeneral] = useState(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem('backupGuard.generalSettings') || '{}')
      return { dateFormat: saved.dateFormat || 'locale', compactMode: Boolean(saved.compactMode) }
    } catch (error) {
      console.error('Unable to load general settings.', error)
      return { dateFormat: 'locale', compactMode: false }
    }
  })

  useEffect(() => {
    document.documentElement.dataset.density = general.compactMode ? 'compact' : 'comfortable'
  }, [general.compactMode])
  const [feedback, setFeedback] = useState(null)
  const accountName = account?.fullName?.trim() || 'Not available'
  const username = account?.username?.trim() || 'Not available'
  const email = account?.email?.trim() || 'Not provided'
  const avatarInitial = settings.displayName.trim().charAt(0).toUpperCase() || 'U'

  function updateNotification(key, checked) {
    setSettings((current) => ({
      ...current,
      notifications: {
        ...current.notifications,
        [key]: checked,
      },
    }))
    setFeedback(null)
  }

  function handleSave(event) {
    event.preventDefault()

    const displayName = settings.displayName.trim()

    if (!displayName) {
      setFeedback({
        type: 'error',
        message: 'Display name is required.',
      })
      return
    }

    if (displayName.length > 60) {
      setFeedback({
        type: 'error',
        message: 'Display name must be 60 characters or fewer.',
      })
      return
    }

    const savedSettings = {
      displayName,
      notifications: settings.notifications,
    }

    try {
      window.localStorage.setItem(
        getStorageKey(account?.username),
        JSON.stringify(savedSettings)
      )
      window.localStorage.setItem('backupGuard.generalSettings', JSON.stringify(general))
      setSettings({
        ...savedSettings,
        storageError: '',
      })
      setFeedback({
        type: 'success',
        message: 'Settings saved in this browser only. Language and display preferences are applied locally.',
      })
    } catch (error) {
      console.error('Unable to save account settings.', error)
      setFeedback({
        type: 'error',
        message: 'Settings could not be saved in this browser.',
      })
    }
  }

  function handleChangePassword() {
    setFeedback({
      type: 'error',
      message:
        'Password changes are unavailable because no Backend password-change API is connected.',
    })
  }

  return localizeTree(
    <div className="settings-page">
      <div className="settings-heading">
        <div>
          <h2>Settings</h2>
          <p>Manage your account, notification preferences, and security details.</p>
        </div>
        <button
          type="submit"
          form="account-settings-form"
          className="settings-save-btn"
        >
          <Save size={17} />
          Save Changes
        </button>
      </div>

      {(feedback || settings.storageError) && (
        <div
          className={`settings-feedback ${
            feedback?.type === 'error' || settings.storageError
              ? 'error'
              : 'success'
          }`}
          role={
            feedback?.type === 'error' || settings.storageError
              ? 'alert'
              : 'status'
          }
        >
          <Info size={17} />
          {feedback?.message || settings.storageError}
        </div>
      )}

      <form
        id="account-settings-form"
        className="settings-layout"
        onSubmit={handleSave}
      >
        <div className="settings-main">
          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-icon blue">
                <MonitorCog size={20} />
              </div>
              <div>
                <h3>General & Appearance</h3>
                <p>Configure language and display preferences for this browser.</p>
              </div>
            </div>

            <div className="settings-field">
              <label htmlFor="settings-language"><Globe size={15} /> Language</label>
              <select
                id="settings-language"
                value={language}
                onChange={(event) => changeLanguage(event.target.value)}
              >
                <option value="th">ไทย</option>
                <option value="en">English</option>
              </select>
              <small className="settings-field-help">Changes the interface language immediately.</small>
            </div>

            <div className="settings-field">
              <label htmlFor="settings-date-format"><CalendarDays size={15} /> Date Format Preference</label>
              <select
                id="settings-date-format"
                value={general.dateFormat}
                onChange={(event) => setGeneral((current) => ({ ...current, dateFormat: event.target.value }))}
              >
                <option value="locale">ตามภาษาที่เลือก (Recommended)</option>
                <option value="dmy">DD/MM/YYYY</option>
                <option value="ymd">YYYY-MM-DD</option>
              </select>
              <small className="settings-field-help">Saved as a preference. Individual pages may continue using their existing date formatter.</small>
            </div>

            <div className="settings-toggle-row">
              <div>
                <strong>Compact Display</strong>
                <p>Reduce spacing in supported settings panels.</p>
              </div>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label="Compact display"
                  checked={general.compactMode}
                  onChange={(event) => setGeneral((current) => ({ ...current, compactMode: event.target.checked }))}
                />
                <span />
              </label>
            </div>
            <div className="settings-frontend-note">These preferences are stored in this browser and do not change company-wide settings.</div>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-icon purple">
                <User size={20} />
              </div>
              <div>
                <h3>Account Settings</h3>
                <p>Manage the current frontend account details.</p>
              </div>
            </div>

            <div className="settings-profile">
              <div className="settings-avatar">{avatarInitial}</div>
              <div>
                <strong>{settings.displayName || accountName}</strong>
                <p>Display name</p>
              </div>
            </div>

            <div className="settings-field">
              <label htmlFor="settings-display-name">Display Name</label>
              <input
                id="settings-display-name"
                type="text"
                value={settings.displayName}
                maxLength={60}
                autoComplete="name"
                onChange={(event) => {
                  setSettings((current) => ({
                    ...current,
                    displayName: event.target.value,
                  }))
                  setFeedback(null)
                }}
                placeholder="Enter your display name"
              />
            </div>

            <div className="settings-field">
              <label>Username</label>
              <div className="settings-readonly">
                <User size={17} />
                {username}
              </div>
            </div>

            <div className="settings-field">
              <label>Email Address</label>
              <div className="settings-readonly">
                <Mail size={17} />
                {email}
              </div>
            </div>

            <div className="settings-frontend-note">
              Account details come from the current Frontend demo sign-in and
              are not verified by a Backend account service.
            </div>

            <button
              type="button"
              className="settings-outline-btn"
              onClick={handleChangePassword}
            >
              <Lock size={16} />
              Change Password
              <span>No API</span>
            </button>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-icon orange">
                <Bell size={20} />
              </div>
              <div>
                <h3>Notification Settings</h3>
                <p>Save preferences for the notification types you want.</p>
              </div>
            </div>

            <div className="settings-toggle-row">
              <div>
                <strong>Enable Notifications</strong>
                <p>Master preference for notification categories below.</p>
              </div>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label="Enable notifications"
                  checked={settings.notifications.enabled}
                  onChange={(event) =>
                    updateNotification('enabled', event.target.checked)
                  }
                />
                <span />
              </label>
            </div>

            <div className="settings-toggle-row">
              <div>
                <strong>Backup Success</strong>
                <p>Preference for successful backup notifications.</p>
              </div>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label="Backup Success notifications"
                  checked={settings.notifications.backupSuccess}
                  disabled={!settings.notifications.enabled}
                  onChange={(event) =>
                    updateNotification('backupSuccess', event.target.checked)
                  }
                />
                <span />
              </label>
            </div>

            <div className="settings-toggle-row">
              <div>
                <strong>Backup Warning</strong>
                <p>Preference for backup warning notifications.</p>
              </div>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label="Backup Warning notifications"
                  checked={settings.notifications.backupWarning}
                  disabled={!settings.notifications.enabled}
                  onChange={(event) =>
                    updateNotification('backupWarning', event.target.checked)
                  }
                />
                <span />
              </label>
            </div>

            <div className="settings-toggle-row">
              <div>
                <strong>Backup Failed</strong>
                <p>Preference for failed backup notifications.</p>
              </div>
              <label className="settings-switch">
                <input
                  type="checkbox"
                  aria-label="Backup Failed notifications"
                  checked={settings.notifications.backupFailed}
                  disabled={!settings.notifications.enabled}
                  onChange={(event) =>
                    updateNotification('backupFailed', event.target.checked)
                  }
                />
                <span />
              </label>
            </div>

            <div className="settings-frontend-note">
              Preferences are stored in this browser only. Notification
              delivery and real backup events are not connected.
            </div>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-icon blue">
                <Server size={20} />
              </div>
              <div>
                <h3>System Information</h3>
                <p>Current application environment.</p>
              </div>
            </div>
            <div className="settings-info-row"><span>Application</span><strong>BackupGuard</strong></div>
            <div className="settings-info-row"><span>Environment</span><strong>Local Development</strong></div>
            <div className="settings-info-row"><span>Database</span><strong><Database size={14} /> MySQL / MariaDB</strong></div>
            <div className="settings-info-row"><span>Storage</span><strong><HardDrive size={14} /> Browser preferences + local database</strong></div>
            <div className="settings-frontend-note">Server deployment details and centralized configuration will be completed after the company server is available.</div>
          </section>

          <section className="settings-card">
            <div className="settings-card-heading">
              <div className="settings-icon green">
                <ShieldCheck size={20} />
              </div>
              <div>
                <h3>Security Settings</h3>
                <p>Current authentication and access-control status.</p>
              </div>
            </div>

            <div className="settings-security-item">
              <div className="settings-security-icon">
                <Lock size={18} />
              </div>
              <div>
                <strong>Authentication</strong>
                <p>
                  Login uses temporary Frontend demo state; no Backend
                  authentication is connected.
                </p>
              </div>
              <span className="settings-status pending">Frontend only</span>
            </div>

            <div className="settings-security-item">
              <div className="settings-security-icon">
                <Clock3 size={18} />
              </div>
              <div>
                <strong>Session</strong>
                <p>
                  Session exists in React memory only and clears on refresh or
                  sign out.
                </p>
              </div>
              <span className="settings-status pending">In memory</span>
            </div>

            <div className="settings-security-item">
              <div className="settings-security-icon">
                <Server size={18} />
              </div>
              <div>
                <strong>IP Access Restriction</strong>
                <p>
                  The Login page message is informational; Backend IP
                  enforcement is not connected.
                </p>
              </div>
              <span className="settings-status pending">Not connected</span>
            </div>

            <div className="settings-security-note">
              <Info size={17} />
              Password changes require a Backend API. Passwords are never
              stored in Browser Storage.
            </div>
          </section>
        </div>
      </form>
    </div>
  )
}
