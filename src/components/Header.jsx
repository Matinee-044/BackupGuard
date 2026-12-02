
import { useState } from 'react'
import {
  Search,
  Bell,
  ChevronDown,
  Menu,
  X,
} from 'lucide-react'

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
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [notificationsOpen, setNotificationsOpen] = useState(false)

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

  return (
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

        <div style={{ position: 'relative' }}>
          <div
            className="header-search"
            style={{ display: 'flex', width: 'min(210px, 30vw)' }}
          >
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
              style={{
                position: 'absolute',
                top: 'calc(100% + 12px)',
                right: 0,
                zIndex: 40,
                width: 260,
                padding: 16,
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                background: '#fff',
                boxShadow: '0 8px 24px rgba(15, 23, 42, .12)',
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
              <p style={{ margin: '12px 0 0', color: '#64748b' }}>
                No notifications.
              </p>
            </div>
          )}
        </div>

        <div className="header-profile">
          <div className="profile-avatar">IT</div>

          <div className="profile-info">
            <strong>IT Administrator</strong>
            <span>Administrator</span>
          </div>

          <ChevronDown size={16} />
        </div>

      </div>

    </header>
  )
}
