import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'
import { parseApiDate } from '../utils/dateTime'

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/backup'

function formatComparison(value, status, formatPercent) {
  if (value === null || value === undefined || value === '') {
    return status === 'Insufficient' ? 'Insufficient' : 'Not defined'
  }

  return formatPercent(value)
}

function getOverallStatus(item) {
  if (
    item.previousStatus === 'Warning' ||
    item.averageStatus === 'Warning'
  ) {
    return 'Warning'
  }

  if (
    item.previousStatus === 'Insufficient' ||
    item.averageStatus === 'Insufficient'
  ) {
    return 'Insufficient'
  }

  return 'Normal'
}

async function fetchMonitoringData(endpoint, offset = 0, filters = {}, limit = 10) {
  const params = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  })

  for (const [key, value] of Object.entries(filters)) {
    if (value !== '' && value !== null && value !== undefined) {
      params.set(key, String(value))
    }
  }

  const response = await fetch(
    `${API_BASE}/size-monitoring/${endpoint}?${params.toString()}`
  )
  let result

  try {
    result = await response.json()
  } catch {
    throw new Error('Backup Size Monitoring API returned an invalid response.')
  }

  if (!response.ok || result?.success !== true || !Array.isArray(result.data)) {
    throw new Error(
      result?.message || `Unable to retrieve Backup Size Monitoring ${endpoint}.`
    )
  }

  return result
}

export default function BackupSizeMonitoring() {
  const {
    localizeTree,
    t,
    formatBytes,
    formatDate,
    formatNumber,
    formatPercent,
  } = useLanguage()
  const [checks, setChecks] = useState([])
  const [alerts, setAlerts] = useState([])
  const [checkTotal, setCheckTotal] = useState(0)
  const [checkPage, setCheckPage] = useState(1)
  const [alertPage, setAlertPage] = useState(1)
  const [totalChecks, setTotalChecks] = useState(0)
  const [alertTotal, setAlertTotal] = useState(0)
  const [scanOptions, setScanOptions] = useState([])
  const [latestScan, setLatestScan] = useState(null)
  const [summary, setSummary] = useState({
    normal: 0,
    warnings: 0,
    insufficient: 0,
  })
  const [scanFilter, setScanFilter] = useState('latest')
  const [dateFilter, setDateFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState('All Sources')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [loadingPage, setLoadingPage] = useState(false)
  const monitoringRequestId = useRef(0)

  const checkFilters = useMemo(() => ({
    scanId: scanFilter,
    date: dateFilter,
    sourceCode: sourceFilter === 'All Sources' ? '' : sourceFilter,
    search: search.trim(),
  }), [dateFilter, scanFilter, search, sourceFilter])

  const loadMonitoring = useCallback(async (isRefresh = false) => {
    const requestId = monitoringRequestId.current + 1
    monitoringRequestId.current = requestId
    setCheckPage(1)
    setAlertPage(1)

    if (isRefresh) {
      setRefreshing(true)
    } else {
      setLoading(true)
      setChecks([])
      setCheckTotal(0)
      setSummary({ normal: 0, warnings: 0, insufficient: 0 })
    }

    setError('')

    try {
      const [checkResult, alertResult] = await Promise.all([
        fetchMonitoringData('checks', 0, checkFilters, 10),
        fetchMonitoringData('alerts', 0, {}, 10),
      ])

      if (requestId !== monitoringRequestId.current) return

      setChecks(checkResult.data)
      setAlerts(alertResult.data)
      setCheckTotal(Number(checkResult.total || 0))
      setTotalChecks(Number(checkResult.totalChecks || 0))
      setAlertTotal(Number(alertResult.total || 0))
      setSummary({
        normal: Number(checkResult.summary?.normal || 0),
        warnings: Number(checkResult.summary?.warnings || 0),
        insufficient: Number(checkResult.summary?.insufficient || 0),
      })
      setScanOptions(checkResult.scanOptions || [])
      setLatestScan(checkResult.latestScan || null)
    } catch (requestError) {
      if (requestId !== monitoringRequestId.current) return

      console.error('Unable to load Backup Size Monitoring:', requestError)
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to connect to the BackupGuard server.'
      )
    } finally {
      if (requestId === monitoringRequestId.current) {
        setLoading(false)
        setRefreshing(false)
      }
    }
  }, [checkFilters])

  useEffect(() => {
    const timeout = window.setTimeout(
      () => loadMonitoring(),
      search ? 250 : 0
    )
    return () => {
      window.clearTimeout(timeout)
    }
  }, [loadMonitoring, search])

  const sourceOptions = useMemo(() => {
    const sources = new Map()

    for (const scan of scanOptions) {
      for (const source of scan.sources || []) {
        sources.set(
          source.sourceCode,
          source.sourceName || source.sourceCode
        )
      }
    }

    return [...sources.entries()]
  }, [scanOptions])

  const filteredChecks = useMemo(
    () => checks,
    [checks]
  )

  const filteredAlerts = useMemo(
    () =>
      alerts.filter(
        (alert) =>
          sourceFilter === 'All Sources' || alert.sourceCode === sourceFilter
      ),
    [alerts, sourceFilter]
  )

  async function goToCheckPage(nextPage) {
    const totalPages = Math.max(1, Math.ceil(checkTotal / 10))
    if (nextPage < 1 || nextPage > totalPages || loadingPage) return

    setLoadingPage(true)
    setError('')
    const requestId = monitoringRequestId.current + 1
    monitoringRequestId.current = requestId

    try {
      const result = await fetchMonitoringData(
        'checks',
        (nextPage - 1) * 10,
        checkFilters,
        10
      )
      if (requestId !== monitoringRequestId.current) return
      setChecks(result.data)
      setCheckTotal(Number(result.total || 0))
      setCheckPage(nextPage)
    } catch (requestError) {
      if (requestId === monitoringRequestId.current) {
        setError(requestError instanceof Error ? requestError.message : 'Unable to load this page.')
      }
    } finally {
      if (requestId === monitoringRequestId.current) setLoadingPage(false)
    }
  }

  const selectedScan = scanFilter === 'latest'
    ? latestScan
    : scanFilter === 'all'
      ? null
      : scanOptions.find((scan) => String(scan.scanId) === scanFilter) || null
  const hasTableFilters =
    Boolean(dateFilter) ||
    sourceFilter !== 'All Sources' ||
    Boolean(search.trim())
  const groupCountLabel =
    scanFilter === 'latest' && !hasTableFilters
    ? 'Latest Scan Groups'
    : scanFilter === 'all' || hasTableFilters
      ? 'Groups in filtered view'
      : 'Selected Scan Groups'

  async function goToAlertPage(nextPage) {
    const totalPages = Math.max(1, Math.ceil(alertTotal / 10))
    if (nextPage < 1 || nextPage > totalPages || loadingPage) return
    setLoadingPage(true)
    try {
      const result = await fetchMonitoringData('alerts', (nextPage - 1) * 10, {}, 10)
      setAlerts(result.data)
      setAlertTotal(Number(result.total || 0))
      setAlertPage(nextPage)
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load alerts.')
    } finally {
      setLoadingPage(false)
    }
  }

  return localizeTree(
    <div className="page-content size-monitoring-page">
      <div className="page-heading">
        <div>
          <h1>Backup Size Monitoring</h1>
          <p>
            Compare backup groups with the previous scan day and the previous
            seven days.
          </p>
        </div>

        <button
          type="button"
          className="refresh-button"
          onClick={() => loadMonitoring(true)}
          disabled={refreshing}
        >
          <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {error && (
        <div className="history-error-message" role="alert">
          <strong>Unable to load size monitoring data</strong>
          <p>{error}</p>
        </div>
      )}

      <section className="history-stats size-monitoring-stats">
        <div className="history-stat-card">
          <div className="history-stat-icon blue">
            <Activity size={20} />
          </div>
          <div className="size-monitoring-stat-content">
            <span>Total Checks</span>
            <strong>{formatNumber(totalChecks)}</strong>
            <small>Checks across all registered backup sources and saved scans.</small>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon blue">
            <Clock3 size={20} />
          </div>
          <div className="size-monitoring-stat-content">
            <span>{groupCountLabel}</span>
            <strong>{formatNumber(checkTotal)}</strong>
            {selectedScan ? (
              <small>
                {t('Scan ID')}: {selectedScan.scanId} · {t('Scan date')}:{' '}
                {formatDate(selectedScan.scannedAt)}
                <br />
                {t('Sources')}:{' '}
                {(selectedScan.sources || [])
                  .map((source) => `${source.sourceName} (${t(source.status)})`)
                  .join(', ') || t('No source results')}
              </small>
            ) : (
              <small>
                {dateFilter
                  ? `${t('Scan date')}: ${formatDate(dateFilter)}`
                  : 'Groups matching the selected filters.'}
              </small>
            )}
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon green">
            <CheckCircle2 size={20} />
          </div>
          <div className="size-monitoring-stat-content">
            <span>Normal</span>
            <strong>{formatNumber(summary.normal)}</strong>
            <small>For the current scan and table filters.</small>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon orange">
            <AlertTriangle size={20} />
          </div>
          <div className="size-monitoring-stat-content">
            <span>Warnings</span>
            <strong>{formatNumber(summary.warnings)}</strong>
            <small>For the current scan and table filters.</small>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon purple">
            <ShieldAlert size={20} />
          </div>
          <div className="size-monitoring-stat-content">
            <span>Insufficient history</span>
            <strong>{formatNumber(summary.insufficient)}</strong>
            <small>For the current scan and table filters.</small>
          </div>
        </div>
      </section>

      <section className="content-card size-monitoring-card">
        <div className="card-header">
          <div>
            <h3>Backup Group Checks</h3>
            <p>
              Changes greater than 20% are flagged. Previous compares with the
              latest earlier successful scan; the 7-day average uses available
              successful scan days (minimum 3 of 7).
            </p>
          </div>
        </div>

        <div className="size-monitoring-toolbar">
          <label className="history-search">
            <Activity size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search source or folder / file group"
              aria-label="Search backup groups"
            />
          </label>

          <select
            value={scanFilter}
            onChange={(event) => {
              setScanFilter(event.target.value)
              setDateFilter('')
            }}
            aria-label="Filter by Scan ID"
          >
            <option value="latest">Latest scan</option>
            <option value="all">All scans</option>
            {[...scanOptions]
              .sort((a, b) => {
                const dateDifference = (parseApiDate(b.scannedAt)?.getTime() || 0) - (parseApiDate(a.scannedAt)?.getTime() || 0)
                return dateDifference || Number(b.scanId) - Number(a.scanId)
              })
              .map((scan) => (
                <option key={scan.scanId} value={String(scan.scanId)}>
                  Scan ID {scan.scanId} · {scan.scanDate} ({scan.groupCount})
                </option>
              ))}
          </select>

          <label className="size-monitoring-date-filter">
            <span>Scan date</span>
            <input
              type="date"
              value={dateFilter}
              onChange={(event) => {
                setDateFilter(event.target.value)
                setScanFilter('all')
              }}
              aria-label="Filter by scan date"
            />
          </label>

          <select
            value={sourceFilter}
            onChange={(event) => setSourceFilter(event.target.value)}
            aria-label="Filter by Backup Source"
          >
            <option value="All Sources">All Sources</option>
            {sourceOptions.map(([sourceCode, sourceName]) => (
              <option key={sourceCode} value={sourceCode}>
                {sourceName}
              </option>
            ))}
          </select>
        </div>

        <div className="size-monitoring-list">
          {filteredChecks.map((check) => {
            const status = getOverallStatus(check)
            return (
              <article className="size-monitoring-item" key={check.id}>
                <div className="size-monitoring-item-heading">
                  <div className="size-monitoring-item-title">
                    <strong>{check.sourceName || check.sourceCode}</strong>
                    <span title={check.groupKey}>{check.displayName || '—'}</span>
                  </div>
                  <span className={`size-monitoring-badge ${status.toLowerCase()}`}>{status}</span>
                </div>
                <div className="size-monitoring-item-meta">
                  <span>Scan #{check.scanId}</span>
                  <span>{formatDate(check.scannedAt)}</span>
                </div>
                <div className="size-monitoring-metrics">
                  <div className="size-monitoring-metric current">
                    <span>Current Size</span>
                    <strong>{formatBytes(check.currentSizeBytes)}</strong>
                  </div>
                  <div className="size-monitoring-metric">
                    <span>Previous Successful Scan</span>
                    <strong>{formatBytes(check.previousSizeBytes)}</strong>
                  </div>
                  <div className="size-monitoring-metric">
                    <span>7-Day Average</span>
                    <strong>{formatBytes(check.average7dSizeBytes)}</strong>
                    <small>{t(`${Number(check.averageSampleDays || 0)}/7 scan days used (minimum 3)`)}</small>
                  </div>
                  <div className="size-monitoring-metric">
                    <span>Change vs Previous</span>
                    <strong className={`size-monitoring-change ${String(check.previousStatus || '').toLowerCase()}`}>
                      {formatComparison(check.changeVsPreviousPct, check.previousStatus, formatPercent)}
                    </strong>
                  </div>
                  <div className="size-monitoring-metric">
                    <span>Change vs Average</span>
                    <strong className={`size-monitoring-change ${String(check.averageStatus || '').toLowerCase()}`}>
                      {formatComparison(check.changeVsAvg7Pct, check.averageStatus, formatPercent)}
                    </strong>
                  </div>
                  <div className="size-monitoring-metric">
                    <span>Last Modified</span>
                    <strong>{check.lastModifiedAt ? formatDate(check.lastModifiedAt, { hour: '2-digit', minute: '2-digit', hour12: false }) : '—'}</strong>
                  </div>
                </div>
              </article>
            )
          })}

          {!loading && filteredChecks.length === 0 && (
            <div className="history-empty">
              <Activity size={25} />
              <strong>No backup size checks found</strong>
              <p>No checks match the selected Scan ID, date, source, and search filters.</p>
            </div>
          )}
          {(loading || loadingPage) && (
            <div className="history-empty">
              <RefreshCw size={20} className="spin" />
              <strong>Loading monitoring data...</strong>
            </div>
          )}
        </div>

        <div className="size-monitoring-pagination">
          <span>Showing {checkTotal === 0 ? 0 : (checkPage - 1) * 10 + 1}–{Math.min(checkPage * 10, checkTotal)} of {formatNumber(checkTotal)} groups</span>
          <div>
            <button type="button" className="history-clear-button" onClick={() => goToCheckPage(checkPage - 1)} disabled={checkPage <= 1 || loadingPage}>Previous</button>
            <span>Page {checkPage} of {Math.max(1, Math.ceil(checkTotal / 10))}</span>
            <button type="button" className="history-clear-button" onClick={() => goToCheckPage(checkPage + 1)} disabled={checkPage >= Math.ceil(checkTotal / 10) || loadingPage}>Next</button>
          </div>
        </div>

        <div className="size-monitoring-footer">
          <span>
            Showing {formatNumber(filteredChecks.length)} on this page / {formatNumber(checkTotal)} matching checks
          </span>
          <span>
            <Clock3 size={13} />
            7-day average requires at least 3 available prior scan days
          </span>
        </div>
      </section>

      <section className="content-card size-monitoring-card">
        <div className="card-header">
          <div>
            <h3>Size Change Alerts</h3>
            <p>Only abnormal groups are stored as alerts.</p>
          </div>
          <span className="size-monitoring-alert-count">
            {formatNumber(alertTotal)} alerts
          </span>
        </div>

        <div className="size-monitoring-alert-list">
          {filteredAlerts.map((alert) => (
            <article className="size-monitoring-alert-item" key={alert.id}>
              <div className="size-monitoring-item-heading">
                <div className="size-monitoring-item-title">
                  <strong>{alert.sourceName || alert.sourceCode}</strong>
                  <span title={alert.groupKey}>{alert.displayName || '—'}</span>
                </div>
                <span className="size-monitoring-badge warning">Warning</span>
              </div>
              <div className="size-monitoring-metrics alert-metrics">
                <div className="size-monitoring-metric current"><span>Current Size</span><strong>{formatBytes(alert.currentSizeBytes)}</strong></div>
                <div className="size-monitoring-metric"><span>Change vs Previous</span><strong>{formatComparison(alert.changeVsPreviousPct, 'Warning', formatPercent)}</strong></div>
                <div className="size-monitoring-metric"><span>Change vs Average</span><strong>{formatComparison(alert.changeVsAvg7Pct, 'Warning', formatPercent)}</strong></div>
                <div className="size-monitoring-metric"><span>Scan Date</span><strong>{formatDate(alert.scannedAt)}</strong></div>
                <div className="size-monitoring-metric alert-reason"><span>Reason</span><strong>{alert.alertReason || 'Backup size changed beyond threshold'}</strong></div>
              </div>
            </article>
          ))}
          {!loading && filteredAlerts.length === 0 && (
            <div className="history-empty">
              <CheckCircle2 size={24} />
              <strong>No size change alerts</strong>
              <p>No group currently exceeds the configured 20% threshold.</p>
            </div>
          )}
        </div>
        <div className="size-monitoring-pagination">
          <span>Showing {alertTotal === 0 ? 0 : (alertPage - 1) * 10 + 1}–{Math.min(alertPage * 10, alertTotal)} of {formatNumber(alertTotal)} alerts</span>
          <div>
            <button type="button" className="history-clear-button" onClick={() => goToAlertPage(alertPage - 1)} disabled={alertPage <= 1 || loadingPage}>Previous</button>
            <span>Page {alertPage} of {Math.max(1, Math.ceil(alertTotal / 10))}</span>
            <button type="button" className="history-clear-button" onClick={() => goToAlertPage(alertPage + 1)} disabled={alertPage >= Math.ceil(alertTotal / 10) || loadingPage}>Next</button>
          </div>
        </div>
      </section>
    </div>
  )
}
