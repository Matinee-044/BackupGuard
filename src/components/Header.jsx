
import { useEffect, useState } from 'react'
import {
  Search,
  Bell,
  ChevronDown,
  Menu,
  X,
  Camera,
  Save,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/backup'
const NOTIFICATIONS_LIMIT = 10

const searchableItems = [
  'tr',
  '.source-card',
  '.stat-card',
  '.checklist-stat-card',
  '.history-stat-card',
  '.schedule-summary-card',
  '.reports-stat-card',
  '.dashboard-panel',
  '.settings-card',
  '.settings-info-row',
  '.system-status-row',
  '.empty-state',
  '.source-summary > div',
  '.reports-progress-list',
].join(', ')

export default function Header({ title, onMenuClick }) {
  const {
    language,
    changeLanguage,
    localizeTree,
    formatBytes,
    formatDate,
    formatPercent,
  } = useLanguage()
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [notificationsError, setNotificationsError] = useState('')

  const [profileOpen, setProfileOpen] = useState(false)
  const [profile, setProfile] = useState(() => {
    try {
      const saved = localStorage.getItem('backupguard_profile')
      return saved
        ? { name: 'IT Administrator', role: 'Administrator', email: '', avatar: '', ...JSON.parse(saved) }
        : { name: 'IT Administrator', role: 'Administrator', email: '', avatar: '' }
    } catch {
      return { name: 'IT Administrator', role: 'Administrator', email: '', avatar: '' }
    }
  })
  const [profileDraft, setProfileDraft] = useState(profile)

  function openProfileMenu() {
    setProfileDraft(profile)
    setProfileOpen((open) => !open)
  }

  function saveProfile() {
    const updated = {
      ...profileDraft,
      name: profileDraft.name.trim() || 'IT Administrator',
      role: profileDraft.role.trim() || 'Administrator',
      email: profileDraft.email.trim(),
    }
    setProfile(updated)
    localStorage.setItem('backupguard_profile', JSON.stringify(updated))
    setProfileOpen(false)
  }

  function handleAvatarChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) return
    if (file.size > 2 * 1024 * 1024) {
      window.alert('Please choose an image smaller than 2 MB.')
      event.target.value = ''
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setProfileDraft((current) => ({ ...current, avatar: String(reader.result || '') }))
    }
    reader.readAsDataURL(file)
  }

  useEffect(() => {
    if (!notificationsOpen) return undefined

    let active = true

    async function loadNotifications() {
      setNotificationsLoading(true)
      setNotificationsError('')

      try {
        const response = await fetch(
          `${API_BASE}/notifications?limit=${NOTIFICATIONS_LIMIT}&offset=0`
        )
        let result

        try {
          result = await response.json()
        } catch {
          throw new Error('Notifications API returned an invalid response.')
        }

        if (
          !response.ok ||
          result?.success !== true ||
          !Array.isArray(result.data)
        ) {
          throw new Error(
            result?.message || 'Unable to retrieve notifications.'
          )
        }

        if (active) {
          setNotifications(result.data)
        }
      } catch (requestError) {
        if (active) {
          setNotificationsError(
            requestError instanceof Error
              ? requestError.message
              : 'Unable to connect to the BackupGuard server.'
          )
        }
      } finally {
        if (active) {
          setNotificationsLoading(false)
        }
      }
    }

    loadNotifications()

    return () => {
      active = false
    }
  }, [notificationsOpen])

  function handleSearchChange(event) {
    const value = event.target.value
    const query = value.trim().toLocaleLowerCase()
    setSearch(value)

    if (!query) {
      setSearchResults([])
      return
    }

    const pageContent = document.querySelector(
      '.main-content > :not(.main-header)'
    )

    if (!pageContent) {
      setSearchResults([])
      return
    }

    const candidates = Array.from(
      pageContent.querySelectorAll(searchableItems)
    )
    const matchingItems = candidates.filter((element) =>
      (element.innerText || '').toLocaleLowerCase().includes(query)
    )
    const results = matchingItems
      .filter((element) =>
        !Array.from(element.querySelectorAll(searchableItems)).some(
          (child) => (child.innerText || '').toLocaleLowerCase().includes(query)
        )
      )
      .slice(0, 8)
      .map((element, index) => ({
        id: `${index}-${element.tagName}`,
        element,
        label: (element.innerText || '').replace(/\s+/g, ' ').trim(),
      }))

    setSearchResults(results)
  }

  return localizeTree(
    <header className="main-header">

      <div className="header-title">
        <button
          type="button"
          className="mobile-menu-button"
          onClick={onMenuClick}
          aria-label="Toggle navigation menu"
        >
          <Menu size={21} />
        </button>

        <div>
          <h2>{title}</h2>
          <p>Southland Rubber</p>
        </div>
      </div>

      <div className="header-actions">

        <select
          className="language-switcher"
          aria-label="Language"
          value={language}
          onChange={(event) => changeLanguage(event.target.value)}
        >
          <option value="th">🇹🇭 ไทย</option>
          <option value="en">🇬🇧 English</option>
        </select>

        <div style={{ position: 'relative' }}>
          <div className="header-search">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search this page..."
              value={search}
              onChange={handleSearchChange}
              aria-label="Search current page"
              aria-expanded={Boolean(search.trim())}
            />
            <span>⌘ K</span>
          </div>

          {search.trim() && (
            <div
              role="status"
              style={{
                position: 'absolute',
                top: 'calc(100% + 8px)',
                right: 0,
                zIndex: 40,
                width: 'min(320px, 80vw)',
                maxHeight: 320,
                overflowY: 'auto',
                padding: 8,
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                background: '#fff',
                boxShadow: '0 8px 24px rgba(15, 23, 42, .12)',
              }}
            >
              {searchResults.length ? (
                searchResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    onClick={() => {
                      result.element.scrollIntoView({
                        behavior: 'smooth',
                        block: 'center',
                      })
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '9px 10px',
                      border: 0,
                      borderRadius: 5,
                      background: 'transparent',
                      color: '#17243a',
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    {result.label.length > 100
                      ? `${result.label.slice(0, 97)}...`
                      : result.label}
                  </button>
                ))
              ) : (
                <p style={{ margin: 0, padding: 10, color: '#64748b' }}>
                  No results found on this page.
                </p>
              )}
            </div>
          )}
        </div>

        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className="header-notification"
            onClick={() => setNotificationsOpen((open) => !open)}
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
          >
            <Bell size={19} />
          </button>

          {notificationsOpen && (
            <div
              role="dialog"
              aria-label="Notifications"
              aria-busy={notificationsLoading}
              style={{
                position: 'absolute',
                top: 'calc(100% + 12px)',
                right: 0,
                zIndex: 40,
                display: 'flex',
                flexDirection: 'column',
                width: 'min(380px, calc(100vw - 24px))',
                maxHeight: 'min(75vh, 640px)',
                padding: 16,
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                background: '#fff',
                boxShadow: '0 8px 24px rgba(15, 23, 42, .12)',
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <strong>Notifications</strong>
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  aria-label="Close notifications"
                  style={{
                    display: 'flex',
                    border: 0,
                    background: 'transparent',
                    color: '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  <X size={18} />
                </button>
              </div>
              {notificationsLoading ? (
                <p
                  role="status"
                  style={{ margin: '12px 0 0', color: '#64748b' }}
                >
                  Loading notifications...
                </p>
              ) : notificationsError ? (
                <p
                  role="alert"
                  style={{ margin: '12px 0 0', color: '#b42318' }}
                >
                  {notificationsError}
                </p>
              ) : notifications.length === 0 ? (
                <p
                  role="status"
                  style={{ margin: '12px 0 0', color: '#64748b' }}
                >
                  No notifications.
                </p>
              ) : (
                <ul
                  aria-label="Notification list"
                  style={{
                    display: 'grid',
                    gap: 12,
                    overflowY: 'auto',
                    minHeight: 0,
                    margin: '12px -4px 0 0',
                    padding: '0 4px 0 0',
                    listStyle: 'none',
                  }}
                >
                  {notifications.map((notification) => (
                    <li
                      key={notification.id}
                      style={{
                        padding: 12,
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        background: '#f8fafc',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong
                            style={{
                              display: 'block',
                              color: '#17243a',
                              fontSize: 13,
                            }}
                          >
                            {notification.sourceName || 'Unknown source'}
                          </strong>
                          <span
                            title={notification.groupKey || ''}
                            style={{
                              display: 'block',
                              overflow: 'hidden',
                              marginTop: 3,
                              color: '#64748b',
                              fontSize: 11,
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {notification.groupKey || '—'}
                          </span>
                        </div>
                        <time
                          style={{
                            flexShrink: 0,
                            color: '#64748b',
                            fontSize: 10,
                          }}
                        >
                          {formatDate(notification.createdAt, {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: false,
                          })}
                        </time>
                      </div>

                      <p
                        style={{
                          margin: '10px 0',
                          color: '#334155',
                          fontSize: 11,
                        }}
                      >
                        {notification.alertReason || 'Size change detected'}
                      </p>

                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: '8px 12px',
                          color: '#64748b',
                          fontSize: 10,
                        }}
                      >
                        <span>
                          Current:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatBytes(notification.currentSizeBytes)}
                          </strong>
                        </span>
                        <span>
                          Previous:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatBytes(notification.previousSizeBytes)}
                          </strong>
                        </span>
                        <span>
                          7-day avg:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatBytes(notification.average7dSizeBytes)}
                          </strong>
                        </span>
                        <span>
                          vs previous:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatPercent(notification.changeVsPreviousPct)}
                          </strong>
                        </span>
                        <span>
                          vs 7-day avg:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatPercent(notification.changeVsAvg7Pct)}
                          </strong>
                        </span>
                        <span>
                          Scanned:{' '}
                          <strong style={{ color: '#17243a' }}>
                            {formatDate(notification.scannedAt, {
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: false,
                            })}
                          </strong>
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="header-profile-wrapper" style={{ position: 'relative' }}>
          <button
            type="button"
            className="header-profile"
            onClick={openProfileMenu}
            aria-label="Open administrator profile"
            aria-expanded={profileOpen}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              border: 0,
              background: 'transparent',
              padding: '5px 7px',
              borderRadius: 10,
              cursor: 'pointer',
              color: 'inherit',
              textAlign: 'left',
            }}
          >
            {profile.avatar ? (
              <img
                src={profile.avatar}
                alt="Profile"
                className="profile-avatar"
                style={{ width: 38, height: 38, borderRadius: '50%', objectFit: 'cover' }}
              />
            ) : (
              <div className="profile-avatar">IT</div>
            )}
            <div className="profile-info">
              <strong>{profile.name}</strong>
              <span>{profile.role}</span>
            </div>
            <ChevronDown size={16} />
          </button>

          {profileOpen && (
            <div
              role="dialog"
              aria-label="Administrator profile settings"
              style={{
                position: 'absolute',
                top: 'calc(100% + 10px)',
                right: 0,
                zIndex: 60,
                width: 'min(320px, calc(100vw - 28px))',
                padding: 18,
                border: '1px solid #E3E9F2',
                borderRadius: 14,
                background: '#FFFFFF',
                boxShadow: '0 14px 38px rgba(20, 35, 60, .16)',
                color: '#263750',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 15 }}>
                <strong style={{ fontSize: 13 }}>Administrator Profile</strong>
                <button
                  type="button"
                  onClick={() => setProfileOpen(false)}
                  aria-label="Close profile settings"
                  style={{ border: 0, background: 'transparent', color: '#718199', cursor: 'pointer', display: 'flex' }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                {profileDraft.avatar ? (
                  <img src={profileDraft.avatar} alt="Profile preview" style={{ width: 52, height: 52, borderRadius: '50%', objectFit: 'cover' }} />
                ) : (
                  <div className="profile-avatar" style={{ width: 52, height: 52, display: 'grid', placeItems: 'center', borderRadius: '50%' }}>IT</div>
                )}
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 10px', border: '1px solid #DDE6F4', borderRadius: 8, background: '#F7F9FE', color: '#3F6FCB', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}>
                  <Camera size={14} />
                  Change photo
                  <input type="file" accept="image/*" onChange={handleAvatarChange} style={{ display: 'none' }} />
                </label>
              </div>

              <label style={{ display: 'block', marginBottom: 10, color: '#596B83', fontSize: 11, fontWeight: 600 }}>
                Display name
                <input
                  type="text"
                  value={profileDraft.name}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, name: event.target.value }))}
                  maxLength={60}
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 5, padding: '9px 10px' }}
                />
              </label>
              <label style={{ display: 'block', marginBottom: 10, color: '#596B83', fontSize: 11, fontWeight: 600 }}>
                Role
                <input
                  type="text"
                  value={profileDraft.role}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, role: event.target.value }))}
                  maxLength={60}
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 5, padding: '9px 10px' }}
                />
              </label>
              <label style={{ display: 'block', marginBottom: 15, color: '#596B83', fontSize: 11, fontWeight: 600 }}>
                Email
                <input
                  type="email"
                  value={profileDraft.email}
                  onChange={(event) => setProfileDraft((current) => ({ ...current, email: event.target.value }))}
                  maxLength={120}
                  placeholder="Enter email (optional)"
                  style={{ display: 'block', width: '100%', boxSizing: 'border-box', marginTop: 5, padding: '9px 10px' }}
                />
              </label>

              <button
                type="button"
                onClick={saveProfile}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                  width: '100%',
                  minHeight: 38,
                  border: '1px solid #356AE6',
                  borderRadius: 9,
                  background: 'linear-gradient(135deg, #4779E8, #3264D5)',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 650,
                  cursor: 'pointer',
                }}
              >
                <Save size={15} />
                Save profile
              </button>
              <p style={{ margin: '10px 0 0', color: '#94A0B1', fontSize: 9, lineHeight: 1.5 }}>
                Profile details are saved in this browser only.
              </p>
            </div>
          )}
        </div>

      </div>

    </header>
  )
}
