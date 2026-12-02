
import { useEffect, useState } from 'react'
import {
  Server,
  Database,
  Files,
  ShieldCheck,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Clock3,
  Cloud,
  RefreshCw,
} from 'lucide-react'

import Sidebar from '../components/Sidebar'
import Header from '../components/Header'
import StatCard from '../components/StatCard'
import BackupSources from './BackupSources'
import BackupChecklist from './BackupChecklist'
import BackupSchedule from './BackupSchedule'
import BackupHistory from './BackupHistory'
import Reports from './Reports'
import Settings from './Settings'
import { getBackupFiles } from '../services/api'

const backupSources = [
  {
    id: 'INET',
    name: 'INET Server',
    detail: 'INET Backup Storage',
    icon: Server,
  },
  {
    id: 'HQ-01',
    name: 'HQ Server 1',
    detail: '172.18.19.4',
    icon: Database,
  },
  {
    id: 'HQ-02',
    name: 'HQ Server 2',
    detail: '172.18.19.8',
    icon: Database,
  },
  {
    id: 'CLOUD',
    name: 'Cloud Backup',
    detail: 'OneDrive',
    icon: Cloud,
  },
]

const validSourceStatuses = new Set([
  'FOUND',
  'EMPTY',
  'NOT_CONFIGURED',
  'UNAVAILABLE',
])
const knownSourceIds = new Set(backupSources.map((source) => source.id))

function normalizeDashboardResponse(response) {
  const data = response?.data

  if (
    response?.success !== true ||
    !data ||
    !Number.isInteger(data.fileCount) ||
    data.fileCount < 0 ||
    typeof data.totalSizeGB !== 'number' ||
    !Number.isFinite(data.totalSizeGB) ||
    data.totalSizeGB < 0 ||
    !Array.isArray(data.sources)
  ) {
    throw new Error('Backup Files API returned an invalid response.')
  }

  const sourceResults = new Map()

  for (const source of data.sources) {
    if (
      !source ||
      typeof source.sourceId !== 'string' ||
      typeof source.sourceName !== 'string' ||
      !source.sourceName.trim() ||
      !knownSourceIds.has(source.sourceId) ||
      !validSourceStatuses.has(source.status) ||
      sourceResults.has(source.sourceId)
    ) {
      throw new Error('Backup Files API returned invalid source status data.')
    }

    sourceResults.set(source.sourceId, {
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      status: source.status,
    })
  }

  const sources = backupSources.map((source) => {
    const result = sourceResults.get(source.id)

    if (!result) {
      throw new Error('Backup Files API did not return all Backup Sources.')
    }

    return result
  })

  return {
    fileCount: data.fileCount,
    totalSizeGB: data.totalSizeGB,
    sources,
  }
}

function formatSizeGB(sizeGB) {
  return `${Number(sizeGB.toFixed(2))} GB`
}

function getSourceStatusClass(status) {
  return status === 'FOUND' ? 'configured' : 'not-configured'
}

function Dashboard({ account, onSignOut }) {
  const [activeMenu, setActiveMenu] = useState('Dashboard')
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [backupData, setBackupData] = useState(null)
  const [requestState, setRequestState] = useState({
    loading: true,
    error: '',
  })
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 768px)')
    const closeSidebarOnDesktop = (event) => {
      if (!event.matches) {
        setMobileSidebarOpen(false)
      }
    }

    mobileViewport.addEventListener('change', closeSidebarOnDesktop)
    return () =>
      mobileViewport.removeEventListener('change', closeSidebarOnDesktop)
  }, [])

  useEffect(() => {
    let active = true

    getBackupFiles()
      .then((response) => {
        const result = normalizeDashboardResponse(response)

        if (active) {
          setBackupData(result)
          setRequestState({ loading: false, error: '' })
        }
      })
      .catch((requestError) => {
        if (active) {
          setBackupData(null)
          setRequestState({
            loading: false,
            error:
              requestError instanceof Error
                ? requestError.message
                : 'Unable to load Backup Dashboard data.',
          })
        }
      })

    return () => {
      active = false
    }
  }, [retryCount])

  function navigateTo(menu) {
    setActiveMenu(menu)
    setMobileSidebarOpen(false)
  }

  function retryDashboardRequest() {
    setBackupData(null)
    setRequestState({ loading: true, error: '' })
    setRetryCount((count) => count + 1)
  }

  const sourceStatuses = backupData?.sources ?? []
  const configuredSources = sourceStatuses.filter(
    (source) => source.status !== 'NOT_CONFIGURED'
  ).length
  const notConfiguredSources = sourceStatuses.filter(
    (source) => source.status === 'NOT_CONFIGURED'
  ).length
  const allSourcesNotConfigured =
    sourceStatuses.length > 0 &&
    notConfiguredSources === sourceStatuses.length
  const hasUnavailableSource = sourceStatuses.some(
    (source) => source.status === 'UNAVAILABLE'
  )
  const backupScannerDescription = requestState.loading
    ? 'Loading source status from Backend'
    : requestState.error
      ? 'Backup source data is unavailable'
      : allSourcesNotConfigured
        ? 'All backup sources are not configured'
        : hasUnavailableSource
          ? 'One or more backup sources are unavailable'
          : 'Source metadata only; file integrity is not verified'
  const backupScannerStatus = requestState.loading
    ? 'Loading'
    : requestState.error
      ? 'Unavailable'
      : allSourcesNotConfigured
        ? 'NOT_CONFIGURED'
        : hasUnavailableSource
          ? 'Source Unavailable'
          : 'Metadata Available'

  const stats = [
    {
      title: 'Backup Sources',
      value: requestState.loading || requestState.error
        ? '—'
        : sourceStatuses.length,
      description: 'Total registered sources',
      icon: Server,
      color: 'blue',
    },
    {
      title: 'Configured Sources',
      value: requestState.loading || requestState.error
        ? '—'
        : configuredSources,
      description: 'Sources with a configured path',
      icon: ShieldCheck,
      color: 'green',
    },
    {
      title: 'Not Configured',
      value: requestState.loading || requestState.error
        ? '—'
        : notConfiguredSources,
      description: 'Sources without a configured path',
      icon: AlertTriangle,
      color: 'orange',
    },
    {
      title: 'Backup Files',
      value: requestState.loading || requestState.error
        ? '—'
        : backupData.fileCount,
      description: requestState.loading || requestState.error
        ? 'Total backup size unavailable'
        : `Total size: ${formatSizeGB(backupData.totalSizeGB)}`,
      icon: Files,
      color: 'purple',
    },
  ]

  return (
    <div className="app-layout">

      <Sidebar
        activeMenu={activeMenu}
        onNavigate={navigateTo}
        onSignOut={onSignOut}
        mobileMenuOpen={mobileSidebarOpen}
      />

      {mobileSidebarOpen && (
        <button
          type="button"
          className="mobile-overlay"
          aria-label="Close navigation menu"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <main className="main-content">

        <Header
          key={activeMenu}
          title={activeMenu}
          onMenuClick={() => setMobileSidebarOpen((open) => !open)}
        />

        {activeMenu === 'Backup Sources' ? (
            <BackupSources />
        ) : activeMenu === 'Backup Checklist' ? (
            <BackupChecklist />
        ) : activeMenu === 'Backup Schedule' ? (
            <BackupSchedule />
        ) : activeMenu === 'Backup History' ? (
            <BackupHistory />
        ) : activeMenu === 'Reports' ? (
            <Reports />
        ) : activeMenu === 'Settings' ? (
            <Settings account={account} />
        ) : (

          // หน้า Dashboard Overview
          <div className="dashboard-content">

            <div className="page-heading">
              <div>
                <h1>Dashboard Overview</h1>
                <p>
                  Monitor and manage your backup files across all sources.
                </p>
              </div>

              <div className="dashboard-date">
                <Clock3 size={16} />
                <span>
                  {requestState.loading
                    ? 'Loading Backend data'
                    : requestState.error
                      ? 'Backend unavailable'
                      : 'Backend data'}
                </span>
              </div>
            </div>

            {requestState.error && (
              <div className="history-error-message" role="alert">
                <strong>Unable to load Dashboard data</strong>
                <p>{requestState.error}</p>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={retryDashboardRequest}
                >
                  <RefreshCw size={15} />
                  Retry
                </button>
              </div>
            )}

            {/* Statistics */}
            <section className="stats-grid">
              {stats.map((item) => (
                <StatCard
                  key={item.title}
                  title={item.title}
                  value={item.value}
                  description={item.description}
                  icon={item.icon}
                  color={item.color}
                />
              ))}
            </section>

            {/* Backup Sources Table */}
            <section className="dashboard-panel">

              <div className="panel-heading">
                <div>
                  <h2>Backup Sources</h2>
                  <p>Overview of all registered backup locations.</p>
                </div>

                <button
                  className="secondary-button"
                  onClick={() => setActiveMenu('Backup Sources')}
                >
                  <Server size={16} />
                  View All Sources
                </button>
              </div>

              <div className="table-wrapper">
                <table className="backup-table">
                  <thead>
                    <tr>
                      <th>Source Name</th>
                      <th>Location</th>
                      <th>Status</th>
                      <th>Last Scan</th>
                    </tr>
                  </thead>

                  <tbody>
                    {backupSources.map((source) => {
                      const SourceIcon = source.icon
                  const sourceStatus = sourceStatuses.find((item) =>
                    item.sourceId === source.id
                  )

                      return (
                        <tr key={source.name}>
                          <td>
                            <div className="source-name">
                              <div className="source-icon">
                                <SourceIcon size={18} />
                              </div>
                              <span>{sourceStatus?.sourceName ?? source.name}</span>
                            </div>
                          </td>

                          <td className="source-detail">
                            {source.detail}
                          </td>

                          <td>
                            <span
                              className={`status-badge ${
                                sourceStatus
                                  ? getSourceStatusClass(sourceStatus.status)
                                  : 'not-configured'
                              }`}
                            >
                              <span className="status-dot" />
                              {requestState.loading
                                ? 'Loading'
                                : requestState.error
                                  ? '—'
                                  : sourceStatus.status}
                            </span>
                          </td>

                          <td className="source-detail">
                            —
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

            </section>

            {/* Bottom Section */}
            <div className="dashboard-bottom-grid">

              <section className="dashboard-panel activity-panel">

                <div className="panel-heading">
                  <div>
                    <h2>Recent Activity</h2>
                    <p>Latest backup monitoring activities.</p>
                  </div>

                  <Activity size={20} className="heading-icon" />
                </div>

                <div className="empty-state">
                  <div className="empty-state-icon">
                    <Activity size={24} />
                  </div>

                  <h3>No activity yet</h3>

                  <p>
                    Backup activities will appear here after the first scan.
                  </p>
                </div>

              </section>

              <section className="dashboard-panel system-panel">

                <div className="panel-heading">
                  <div>
                    <h2>System Status</h2>
                    <p>BackupGuard monitoring status.</p>
                  </div>

                  <RefreshCw size={19} className="heading-icon" />
                </div>

                <div className="system-status-row">
                  <div className="system-status-icon">
                    <CheckCircle2 size={20} />
                  </div>

                  <div>
                    <strong>Frontend Interface</strong>
                    <p>Running</p>
                  </div>

                  <span className="running-badge">Online</span>
                </div>

                <div className="system-status-row">
                  <div className="system-status-icon pending-icon">
                    <Clock3 size={20} />
                  </div>

                  <div>
                    <strong>Backup Scanner</strong>
                    <p>{backupScannerDescription}</p>
                  </div>

                  <span className="pending-badge">{backupScannerStatus}</span>
                </div>

              </section>

            </div>

            <footer className="dashboard-footer">
              BackupGuard © 2026. Backup Monitoring System.
            </footer>

          </div>
        )}

      </main>
    </div>
  )
}

export default Dashboard
