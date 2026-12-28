import RestoreVerification from './RestoreVerification'
import { useEffect, useState } from 'react'
import {
  Server,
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
import DailyBackupChart from '../components/DailyBackupChart'
import BackupSources from './BackupSources'
import BackupChecklist from './BackupChecklist'
import BackupSchedule from './BackupSchedule'
import BackupHistory from './BackupHistory'
import BackupSizeMonitoring from './BackupSizeMonitoring'
import Reports from './Reports'
import Settings from './Settings'
import { getDashboardSummary } from '../services/api'
import { useLanguage } from '../i18n/language-context'
import { parseApiDate } from '../utils/dateTime'

function normalizeDashboardResponse(response) {
  const data = response?.data
  if (response?.success !== true || !data || !Array.isArray(data.sources)) {
    throw new Error('Dashboard Summary API returned an invalid response.')
  }
  const sources = data.sources.map((source) => ({
    sourceId: String(source.sourceId),
    sourceName: String(source.sourceName || source.sourceId),
    location: String(source.folderPath || source.location || ''),
    storageType: String(source.storageType || 'UNKNOWN'),
    status: String(source.status || 'NOT_SCANNED'),
    lastScanAt: source.lastScanAt || null,
    message: String(source.message || ''),
    fileCount: Number(source.fileCount || 0),
    totalSizeBytes: Number(source.totalSizeBytes || 0),
  }))
  const successful = sources.filter((source) => ['FOUND', 'EMPTY'].includes(source.status))
  const totalSizeBytes = successful.reduce((sum, source) => sum + source.totalSizeBytes, 0)
  return {
    fileCount: successful.reduce((sum, source) => sum + source.fileCount, 0),
    totalSizeGB: totalSizeBytes / (1024 ** 3),
    sources,
  }
}

function formatSizeGB(sizeGB, formatNumber) {
  return `${formatNumber(sizeGB, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })} GB`
}

function getSourceStatusClass(status) {
  return status === 'FOUND' ? 'configured' : 'not-configured'
}

function Dashboard({ account, onSignOut }) {
  const { localizeTree, formatNumber, formatDate } = useLanguage()

  const [activeMenu, setActiveMenu] = useState('Dashboard')
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false)
  const [backupData, setBackupData] = useState(null)

  const [requestState, setRequestState] = useState({
    loading: true,
    error: '',
  })

  const [retryCount, setRetryCount] = useState(0)


  const [recentActivities, setRecentActivities] = useState([])
  const [dailyHistory, setDailyHistory] = useState([])
  const [activityLoading, setActivityLoading] = useState(true)
  const [activityError, setActivityError] = useState('')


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
    if (activeMenu !== 'Dashboard') return
    let active = true
    const loadSummary = async (showLoading = false) => {
      if (showLoading) setRequestState((state) => ({ ...state, loading: true, error: '' }))
      try {
        const response = await getDashboardSummary()
        const result = normalizeDashboardResponse(response)
        if (active) {
          setBackupData(result)
          setRequestState({ loading: false, error: '' })
        }
      } catch (requestError) {
        if (active) setRequestState({ loading: false, error: requestError instanceof Error ? requestError.message : 'Unable to load Dashboard data.' })
      }
    }
    loadSummary(true)
    const interval = window.setInterval(() => loadSummary(false), 30000)
    const onFocus = () => { if (document.visibilityState === 'visible') loadSummary(false) }
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [retryCount, activeMenu])


useEffect(() => {
  if (activeMenu !== 'Dashboard') return

  let active = true

  async function loadRecentActivities() {
    try {
      setActivityLoading(true)
      setActivityError('')

      const response = await fetch('/api/backup/dashboard-history')

      if (!response.ok) {
        throw new Error(`Server returned ${response.status}`)
      }

      const result = await response.json()

      if (!result.success || !Array.isArray(result.data)) {
        throw new Error('Invalid Backup History response.')
      }

    if (active) {
  setDailyHistory(result.data)
  const activeSources = result.data
    .sort((a, b) => new Date(b.startedAt) - new Date(a.startedAt))
  const latestScanId = activeSources[0]?.scanId
  const latestActivities = activeSources
    .filter((item) => item.scanId === latestScanId)

  setRecentActivities(latestActivities)
}
    } catch (error) {
      if (active) {
        setActivityError(error.message || 'Unable to load scan history.')
      }
    } finally {
      if (active) {
        setActivityLoading(false)
      }
    }
  }

  loadRecentActivities()
  const interval = window.setInterval(loadRecentActivities, 30000)
  const onFocus = () => { if (document.visibilityState === 'visible') loadRecentActivities() }
  document.addEventListener('visibilitychange', onFocus)

  return () => {
    active = false
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', onFocus)
  }
}, [activeMenu])


  function navigateTo(menu) {
    setActiveMenu(menu)
    setMobileSidebarOpen(false)
  }

  function retryDashboardRequest() {
    setBackupData(null)

    setRequestState({
      loading: true,
      error: '',
    })

    setRetryCount((count) => count + 1)
  }

  const sourceStatuses = backupData?.sources ?? []

  const configuredSources = sourceStatuses.filter((source) => Boolean(source.location)).length

  const notConfiguredSources = sourceStatuses.filter((source) => !source.location).length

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
      value:
        requestState.loading || requestState.error
          ? '—'
          : formatNumber(sourceStatuses.length),
      description: 'Total registered sources',
      icon: Server,
      color: 'blue',
    },
    {
      title: 'Configured Sources',
      value:
        requestState.loading || requestState.error
          ? '—'
          : formatNumber(configuredSources),
      description: 'Sources with a configured path',
      icon: ShieldCheck,
      color: 'green',
    },
    {
      title: 'Not Configured',
      value:
        requestState.loading || requestState.error
          ? '—'
          : formatNumber(notConfiguredSources),
      description: 'Sources without a configured path',
      icon: AlertTriangle,
      color: 'orange',
    },
    {
      title: 'Backup Files',
      value:
        requestState.loading || requestState.error
          ? '—'
          : formatNumber(backupData.fileCount),
      description:
        requestState.loading || requestState.error
          ? 'Total backup size unavailable'
          : `Total size: ${formatSizeGB(
              backupData.totalSizeGB,
              formatNumber
            )}`,
      icon: Files,
      color: 'purple',
    },
  ]

  return localizeTree(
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
          onMenuClick={() =>
            setMobileSidebarOpen((open) => !open)
          }
        />

        {activeMenu === 'Backup Sources' ? (
          <BackupSources />
        ) : activeMenu === 'Backup Checklist' ? (
          <BackupChecklist />
        ) : activeMenu === 'Backup Schedule' ? (
          <BackupSchedule />
        ) : activeMenu === 'Backup History' ? (
          <BackupHistory />
        ) : activeMenu === 'Size Monitoring' ? (
          <BackupSizeMonitoring />
        ) : activeMenu === 'Reports' ? (
  <Reports />
) : activeMenu === 'Settings' ? (
  <Settings account={account} />
) : activeMenu === 'Restore Verification' ? (
  <RestoreVerification />
) : (
  <div className="dashboard-content">
            <div className="page-heading">
              <div>
                <h1>Dashboard Overview</h1>
                <p>
                  Monitor and manage your backup files across all sources.
                </p>
              </div>

              <div className="backend-info">
                <CheckCircle2 size={18} />
                <span>Backend connected</span>
                <button type="button" className="secondary-button" onClick={retryDashboardRequest} disabled={requestState.loading}>
                  <RefreshCw size={15} /> Refresh
                </button>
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

            <DailyBackupChart
              records={dailyHistory}
              loading={activityLoading}
              error={activityError}
            />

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
                    {sourceStatuses.map((source) => {
                      const SourceIcon = source.storageType === 'ONEDRIVE' ? Cloud : Server

                      const sourceStatus = source

                      return (
                        <tr key={source.sourceId}>
                          <td>
                            <div className="source-name">
                              <div className="source-icon">
                                <SourceIcon size={18} />
                              </div>

                              <span>{source.sourceName}</span>
                            </div>
                          </td>

                          <td
                            className="source-detail"
                            title={sourceStatus?.message || undefined}
                          >
                            {source.location || '—'}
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
                                  : sourceStatus?.status ?? '—'}
                            </span>
                          </td>

                          <td className="source-detail">
                            {requestState.loading
                              ? 'Loading'
                              : requestState.error
                                ? '—'
                                : sourceStatus?.lastScanAt
                                  ? formatDate(parseApiDate(sourceStatus.lastScanAt), {
                                      dateStyle: 'short',
                                      timeStyle: 'short',
                                    })
                                  : '—'}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="dashboard-bottom-grid">
              <section className="dashboard-panel activity-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Recent Activity</h2>
                    <p>Latest backup monitoring activities.</p>
                  </div>

                  <Activity size={20} className="heading-icon" />
                </div>


{activityLoading ? (
  <div className="empty-state">
    <RefreshCw size={24} />
    <p>Loading recent activities...</p>
  </div>
) : activityError ? (
  <div className="empty-state">
    <AlertTriangle size={24} />
    <h3>Unable to load activities</h3>
    <p>{activityError}</p>
  </div>
) : recentActivities.length === 0 ? (
  <div className="empty-state">
    <div className="empty-state-icon">
      <Activity size={24} />
    </div>
    <h3>No activity yet</h3>
    <p>Backup activities will appear here after the first scan.</p>
  </div>
) : (
  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '18px' }}>
    {recentActivities.map((item) => (
      <div
        key={item.scanResultId}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '10px 0',
          borderBottom: '1px solid #edf0f4',
        }}
      >
        <div style={{ minWidth: 0 }}>
          <strong style={{ display: 'block', fontSize: '13px' }}>
            {item.source}
          </strong>
          <span style={{ fontSize: '12px', color: '#8a94a6' }}>
            {item.startedAt
              ? formatDate(parseApiDate(item.startedAt), { dateStyle: 'short', timeStyle: 'medium' })
              : '—'}
          </span>
          <div style={{ fontSize: '12px', color: '#8a94a6', marginTop: '3px' }}>
            {Number(item.totalFiles || 0).toLocaleString('th-TH')} files
          </div>
        </div>

        <span
          className={`history-status ${
            String(item.result || 'Running').toLowerCase()
          }`}
          style={{ flexShrink: 0 }}
        >
          <span />
          {item.result || 'Running'}
        </span>
      </div>
    ))}
  </div>
)}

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

                  <span className="pending-badge">
                    {backupScannerStatus}
                  </span>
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
