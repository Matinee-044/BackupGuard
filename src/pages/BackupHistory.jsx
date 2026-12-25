
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Search,
  History,
  CheckCircle2,
  AlertTriangle,
  Files,
  Eye,
  X,
  CalendarDays,
  RefreshCw,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'

// Backend API
const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  'http://localhost:5000/api/backup'

const resultOptions = ['Success', 'Warning', 'Failed', 'Running']
function parseBackupTimestamp(value) {
  if (!value) return null

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }

  if (typeof value === 'string') {
    const trimmed = value.trim()
    // PostgreSQL timestamp/timestamp-without-time-zone may be serialized
    // without an offset. In this application those values represent UTC.
    const hasTimezone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)
    const normalized = !hasTimezone && /^\\d{4}-\\d{2}-\\d{2}[ T]\\d{2}:\\d{2}:\\d{2}/.test(trimmed)
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed
    const parsed = new Date(normalized)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function formatBangkokDateTime(value, locale = 'en-GB', options = {}) {
  const date = parseBackupTimestamp(value)
  if (!date) return value ? String(value) : '—'

  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Bangkok',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...options,
  }).format(date)
}

function formatDateTime(value, formatDate) {
  return formatBangkokDateTime(value, 'en-GB', {
    second: '2-digit',
  })
}

function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—'

  const value = Number(seconds)

  if (!Number.isFinite(value)) return '—'

  const hours = Math.floor(value / 3600)
  const minutes = Math.floor((value % 3600) / 60)
  const remainingSeconds = value % 60

  return [hours, minutes, remainingSeconds]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

function getSearchableDate(value, locale) {
  if (!value) return ''

  const date = parseBackupTimestamp(value)

  if (!date) {
    return String(value).toLowerCase()
  }

  return [
    String(value),
    new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Bangkok' }).format(date),
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Bangkok',
    }).format(date),
  ]
    .join(' ')
    .toLowerCase()
}

function normalizeRecord(item) {
  return {
    ...item,
    id: item.id || `SCAN-${item.scanResultId}`,
    sourceId: item.sourceId || '',
    source: item.source || item.sourceName || item.sourceId || 'Unknown',
    totalFiles: Number(item.totalFiles || 0),
    successfulFiles: Number(item.successfulFiles || 0),
    warningFiles: Number(item.warningFiles || 0),
    failedFiles: Number(item.failedFiles || 0),
    durationSeconds:
      item.durationSeconds === null || item.durationSeconds === undefined
        ? null
        : Number(item.durationSeconds),
    result: item.result || 'Running',
    errorMessage: item.errorMessage || '',
    fileIssues: item.fileIssues || [],
    files: item.files || [],
  }
}

function BackupHistory() {
  const { localizeTree, locale, formatDate, formatNumber } = useLanguage()
  const [history, setHistory] = useState([])
  const [registeredSources, setRegisteredSources] = useState([])
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState('All Sources')
  const [resultFilter, setResultFilter] = useState('All Results')
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  const [selectedRecord, setSelectedRecord] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [scanFeedback, setScanFeedback] = useState(null)
  const [scanResults, setScanResults] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [error, setError] = useState('')
  const scanInProgress = useRef(false)

  const normalizedSearch = search.trim().toLowerCase()

  // โหลดประวัติจาก PostgreSQL
  const loadHistory = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }

      setError('')

      const [response, sourceResponse] = await Promise.all([
        fetch(`${API_BASE}/history`),
        fetch(`${API_BASE}/sources`),
      ])

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}`)
      }

      const result = await response.json()

      if (!result.success) {
        throw new Error(
          result.message || 'Unable to retrieve backup history'
        )
      }

      const records = Array.isArray(result.data)
        ? result.data.map(normalizeRecord)
        : []

      setHistory(records)
      if (sourceResponse.ok) {
        const sourceResult = await sourceResponse.json()
        if (sourceResult.success && Array.isArray(sourceResult.data)) {
          setRegisteredSources(sourceResult.data)
        }
      }
    } catch (err) {
      console.error('Load Backup History Error:', err)
      setError(err.message || 'Unable to connect to BackupGuard Backend')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadHistory()
  }, [loadHistory])

  // แสดงประวัติจากทุก Source ที่มีบันทึก โดยเรียงใหม่ไปเก่า
  const activeHistory = useMemo(() => history
    .slice()
    .sort((a, b) => {
      const dateA = new Date(a.startedAt || 0).getTime() || 0
      const dateB = new Date(b.startedAt || 0).getTime() || 0
      return dateB - dateA
    }), [history])

  // ค้นหาและกรองประวัติ
  const filteredHistory = useMemo(() => {
    return activeHistory.filter((item) => {
      const matchesSearch =
        !normalizedSearch ||
        String(item.id).toLowerCase().includes(normalizedSearch) ||
        String(item.source).toLowerCase().includes(normalizedSearch) ||
        getSearchableDate(item.startedAt, locale).includes(normalizedSearch) ||
        getSearchableDate(item.endedAt, locale).includes(normalizedSearch)

      const matchesSource =
        sourceFilter === 'All Sources' ||
        item.sourceId === sourceFilter

      const matchesResult =
        resultFilter === 'All Results' ||
        item.result === resultFilter

      return matchesSearch && matchesSource && matchesResult
    })
  }, [activeHistory, normalizedSearch, sourceFilter, resultFilter, locale])

  const totalPages = Math.max(1, Math.ceil(filteredHistory.length / pageSize))
  const pageRecords = filteredHistory.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [normalizedSearch, sourceFilter, resultFilter])

  // ปิด Modal ด้วยปุ่ม Escape
  useEffect(() => {
    if (!selectedRecord) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSelectedRecord(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [selectedRecord])

  // สถิติจากข้อมูลจริง
  const totalScans = activeHistory.length

  const successfulScans = activeHistory.filter(
    (item) => item.result === 'Success'
  ).length

  const failedScans = activeHistory.filter(
    (item) => item.result === 'Failed'
  ).length

  const totalFiles = activeHistory.reduce(
    (sum, item) => sum + item.totalFiles,
    0
  )

  // เปิดรายละเอียดจาก Backend
  async function handleViewRecord(item) {
    setSelectedRecord({
      ...item,
      files: [],
    })

    setDetailLoading(true)

    try {
      const response = await fetch(
        `${API_BASE}/history/${item.scanResultId}`
      )

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}`)
      }

      const result = await response.json()

      if (!result.success) {
        throw new Error(
          result.message || 'Unable to retrieve scan details'
        )
      }

      const detail = result.data

      setSelectedRecord((current) => {
        if (
          !current ||
          current.scanResultId !== item.scanResultId
        ) {
          return current
        }

        return {
          ...current,
          ...detail,
          id: item.id,
          source: item.source,
          sourceId: item.sourceId,
          files: detail.files || [],
          totalFiles: Number(detail.totalFiles || 0),
          totalSizeBytes: Number(detail.totalSizeBytes || 0),
          errorMessage:
            detail.errorMessage || item.errorMessage || '',
        }
      })
    } catch (err) {
      console.error('Load Scan Details Error:', err)

      setSelectedRecord((current) => {
        if (
          !current ||
          current.scanResultId !== item.scanResultId
        ) {
          return current
        }

        return {
          ...current,
          detailError: err.message,
        }
      })
    } finally {
      setDetailLoading(false)
    }
  }

  async function handleScanNow() {
    if (scanInProgress.current) {
      return
    }

    scanInProgress.current = true
    setScanning(true)
    setScanFeedback(null)
    setScanResults([])
    let shouldReloadHistory = false

    try {
      const response = await fetch(`${API_BASE}/scan`, {
        method: 'POST',
      })
      shouldReloadHistory = true

      let result

      try {
        result = await response.json()
      } catch {
        throw new Error('Backup Scan API returned an invalid response.')
      }

      if (!response.ok || result?.success !== true) {
        throw new Error(
          result?.message || `HTTP Error ${response.status}`
        )
      }

      if (
        !Array.isArray(result.sources) ||
        !result.sources.every(
          (source) =>
            source && typeof source.sourceId === 'string'
        )
      ) {
        throw new Error(
          'Backup Scan API did not return valid source results.'
        )
      }

      const sourceResults = result.sources

      setScanResults(sourceResults)

      const failedSources = sourceResults.filter(
        (source) =>
          source.scanStatus !== 'Success' ||
          ['UNAVAILABLE', 'NOT_CONFIGURED'].includes(source.status)
      )
      const feedbackType =
        failedSources.length === 0 && result.scanStatus === 'Success'
          ? 'success'
          : failedSources.length === sourceResults.length
            ? 'error'
            : 'warning'
      const feedbackMessage =
        feedbackType === 'success'
          ? 'Backup scan completed successfully.'
          : feedbackType === 'error'
            ? 'Backup scan completed, but all sources failed.'
            : `Backup scan completed with issues: ${failedSources
                .map((source) => source.sourceId)
                .join(', ')}.`

      setScanFeedback({
        type: feedbackType,
        message: feedbackMessage,
      })
    } catch (err) {
      console.error('Backup Scan Error:', err)
      setScanFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to complete the backup scan.',
      })
    } finally {
      if (shouldReloadHistory) {
        await loadHistory(true)
      }
      scanInProgress.current = false
      setScanning(false)
    }
  }

  function clearFilters() {
    setSearch('')
    setSourceFilter('All Sources')
    setResultFilter('All Results')
    setCurrentPage(1)
  }

  return localizeTree(
    <div className="dashboard-content">
      {/* Page Heading */}
      <div className="page-heading">
        <div>
          <h1>Backup History</h1>
          <p>
            Review previous backup verification activities and results.
          </p>
        </div>

        <div className="history-date-label">
          <CalendarDays size={16} />
          <span>Live Scan Records</span>
        </div>
      </div>

      {/* Statistics */}
      <section className="history-stats">
        <div className="history-stat-card">
          <div className="history-stat-icon blue">
            <History size={21} />
          </div>
          <div>
            <span>Total Records</span>
            <strong>{formatNumber(totalScans)}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Successful</span>
            <strong>{formatNumber(successfulScans)}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon orange">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Failed</span>
            <strong>{formatNumber(failedScans)}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon purple">
            <Files size={21} />
          </div>
          <div>
            <span>Files Checked</span>
            <strong>{formatNumber(totalFiles)}</strong>
          </div>
        </div>
      </section>

      {/* History Table */}
      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Scan History Records</h2>
            <p>
              History of backup verification across registered backup sources.
            </p>
          </div>

          <div className="history-scan-actions">
            <span className="history-record-count">
              {formatNumber(filteredHistory.length)} Records
            </span>

            <button
              type="button"
              className="history-view-button"
              onClick={() => loadHistory(true)}
              disabled={refreshing || scanning}
            >
              <RefreshCw
                size={15}
                className={refreshing ? 'spin' : ''}
              />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </button>

            <button
              type="button"
              className="history-view-button history-scan-button"
              onClick={handleScanNow}
              disabled={scanning || refreshing}
            >
              <RefreshCw
                size={15}
                className={scanning ? 'spin' : ''}
              />
              {scanning ? 'Scanning...' : 'Scan Now'}
            </button>
          </div>
        </div>

        {scanFeedback && (
          <div
            className={`history-scan-feedback ${scanFeedback.type}`}
            role={scanFeedback.type === 'success' ? 'status' : 'alert'}
          >
            {scanFeedback.type === 'success' ? (
              <CheckCircle2 size={17} />
            ) : (
              <AlertTriangle size={17} />
            )}
            <strong>{scanFeedback.message}</strong>
          </div>
        )}

        {scanResults.length > 0 && (
          <div className="history-scan-results" aria-live="polite">
            {scanResults.map((source) => {
              const status = source.scanStatus || source.status || 'Unknown'
              const statusClass =
                source.scanStatus === 'Success'
                  ? 'success'
                  : source.scanStatus === 'Failed' ||
                      ['UNAVAILABLE', 'NOT_CONFIGURED'].includes(
                        source.status
                      )
                    ? 'failed'
                    : 'running'

              return (
                <div
                  className="history-scan-result"
                  key={source.sourceId}
                >
                  <div className="history-scan-result-heading">
                    <strong>{source.sourceId}</strong>
                    <span className={`history-status ${statusClass}`}>
                      <span />
                      {status}
                    </span>
                  </div>
                  <p>{source.sourceName || source.sourceId}</p>
                  {(source.errorMessage || source.message) && (
                    <p className="history-scan-result-error">
                      {source.errorMessage || source.message}
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Search and Filters */}
        <div className="history-toolbar">
          <div className="history-search">
            <Search size={17} />
            <input
              type="search"
              aria-label="Search Scan ID, source, or date"
              placeholder="Search Scan ID, source, or date..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(event) => setSourceFilter(event.target.value)}
          >
            <option>All Sources</option>
            {registeredSources.map((source) => (
              <option key={source.sourceCode || source.sourceId} value={source.sourceCode || source.sourceId}>
                {source.sourceName || source.name || source.sourceCode || source.sourceId}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by result"
            value={resultFilter}
            onChange={(event) => setResultFilter(event.target.value)}
          >
            <option>All Results</option>
            {resultOptions.map((result) => (
              <option key={result}>{result}</option>
            ))}
          </select>

          <button
            type="button"
            className="history-clear-button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        </div>

        {/* Loading */}
        {loading && (
          <div className="history-empty">
            <RefreshCw size={25} className="spin" />
            <strong>Loading Backup History...</strong>
            <p>Connecting to PostgreSQL database.</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="history-note">
            <AlertTriangle size={18} />
            <div>
              <strong>Unable to Load Backup History</strong>
              <p>{error}</p>
              <button
                type="button"
                className="history-view-button"
                onClick={() => loadHistory(true)}
              >
                <RefreshCw size={15} />
                Try Again
              </button>
            </div>
          </div>
        )}

        {/* Table */}
        {!loading && !error && (
          <>
            <div className="history-card-list">
              {pageRecords.length > 0 ? (
                pageRecords.map((item) => (
                  <article className="history-record-card" key={item.scanResultId || item.id}>
                    <div className="history-record-top">
                      <div className="history-record-identity">
                        <span className="history-record-label">SCAN ID</span>
                        <strong className="history-id">{item.id}</strong>
                        <span className="history-record-source">{item.source}</span>
                      </div>
                      <span className={`history-status ${String(item.result).toLowerCase()}`}>
                        <span />
                        {item.result}
                      </span>
                    </div>

                    <div className="history-record-metrics">
                      <div>
                        <span>START TIME</span>
                        <strong>{formatDateTime(item.startedAt, formatDate)}</strong>
                      </div>
                      <div>
                        <span>END TIME</span>
                        <strong>{formatDateTime(item.endedAt, formatDate)}</strong>
                      </div>
                      <div>
                        <span>DURATION</span>
                        <strong>{formatDuration(item.durationSeconds)}</strong>
                      </div>
                      <div>
                        <span>TOTAL FILES</span>
                        <strong>{formatNumber(item.totalFiles)}</strong>
                      </div>
                      <div>
                        <span>PROBLEM FILES</span>
                        <strong>{formatNumber(item.warningFiles + item.failedFiles)}</strong>
                      </div>
                    </div>

                    <div className="history-record-actions">
                      <button
                        type="button"
                        className="history-view-button"
                        onClick={() => handleViewRecord(item)}
                      >
                        <Eye size={15} />
                        View Details
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <div className="history-empty">
                  <History size={28} />
                  <strong>No history found</strong>
                  <p>No records match this search and filter combination.</p>
                </div>
              )}
            </div>

            <div className="history-pagination">
              <span>
                Showing {filteredHistory.length === 0 ? 0 : (currentPage - 1) * pageSize + 1}
                {'–'}{Math.min(currentPage * pageSize, filteredHistory.length)} of {formatNumber(filteredHistory.length)} records
              </span>
              <div className="history-pagination-controls">
                <button
                  type="button"
                  className="history-view-button"
                  onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                  disabled={currentPage <= 1}
                >
                  <ChevronLeft size={15} /> Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button
                  type="button"
                  className="history-view-button"
                  onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                  disabled={currentPage >= totalPages}
                >
                  Next <ChevronRight size={15} />
                </button>
              </div>
            </div>

            <div className="history-footer">
              <span>Newest scans are shown first.</span>
              <span>Connected to PostgreSQL Database</span>
            </div>
          </>
        )}
      </section>

      {/* Detail Modal */}
      {selectedRecord && (
        <div
          className="history-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedRecord(null)
            }
          }}
        >
          <section
            className="history-modal history-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="history-details-title"
          >
            <div className="history-modal-heading">
              <div>
                <h2 id="history-details-title">Scan Details</h2>
                <p>{selectedRecord.id}</p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedRecord(null)}
                aria-label="Close scan details"
              >
                <X size={20} />
              </button>
            </div>

            {detailLoading ? (
              <div className="history-empty">
                <RefreshCw size={25} className="spin" />
                <strong>Loading Scan Details...</strong>
              </div>
            ) : (
              <>
                <div className="history-detail-grid">
                  <div>
                    <span>Scan ID</span>
                    <strong>{selectedRecord.id}</strong>
                  </div>

                  <div>
                    <span>Source</span>
                    <strong>{selectedRecord.source}</strong>
                  </div>

                  <div>
                    <span>Start Time</span>
                    <strong>
                      {formatDateTime(selectedRecord.startedAt, formatDate)}
                    </strong>
                  </div>

                  <div>
                    <span>End Time</span>
                    <strong>
                      {formatDateTime(selectedRecord.endedAt, formatDate)}
                    </strong>
                  </div>

                  <div>
                    <span>Duration</span>
                    <strong>
                      {formatDuration(selectedRecord.durationSeconds)}
                    </strong>
                  </div>

                  <div>
                    <span>Total Files</span>
                    <strong>{formatNumber(selectedRecord.totalFiles)}</strong>
                  </div>

                  <div>
                    <span>Successful Files</span>
                    <strong className="history-passed">
                      {formatNumber(selectedRecord.successfulFiles)}
                    </strong>
                  </div>

                  <div>
                    <span>Warning Files</span>
                    <strong className="history-warning-count">
                      {formatNumber(selectedRecord.warningFiles)}
                    </strong>
                  </div>

                  <div>
                    <span>Failed Files</span>
                    <strong className="history-issues">
                      {formatNumber(selectedRecord.failedFiles)}
                    </strong>
                  </div>
                </div>

                <div className="history-modal-result">
                  <span>Scan Result</span>
                  <span
                    className={`history-status ${String(
                      selectedRecord.result
                    ).toLowerCase()}`}
                  >
                    <span />
                    {selectedRecord.result}
                  </span>
                </div>

                {/* Error Message */}
                {selectedRecord.errorMessage && (
                  <div className="history-error-message">
                    <strong>Error Message</strong>
                    <p>{selectedRecord.errorMessage}</p>
                  </div>
                )}

                {/* Detail API Error */}
                {selectedRecord.detailError && (
                  <div className="history-error-message">
                    <strong>Unable to Load Details</strong>
                    <p>{selectedRecord.detailError}</p>
                  </div>
                )}

                {/* Actual Files from Database */}
                <div className="history-issue-list">
                  <h3>
                    Backup Files ({selectedRecord.files?.length || 0})
                  </h3>

                  {selectedRecord.files?.length > 0 ? (
                    selectedRecord.files.map((file) => (
                      <div
                        className="history-issue-item"
                        key={file.id}
                      >
                        <strong>{file.fileName}</strong>
                        <p>
                          Size: {(
                            Number(file.sizeBytes || 0) /
                            (1024 * 1024)
                          ).toLocaleString(locale, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}MB
                        </p>
                        <p>
                          Modified: {formatDateTime(file.modifiedAt, formatDate)}
                        </p>
                      </div>
                    ))
                  ) : (
                    <p className="history-no-details">
                      No backup files were recorded for this scan.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  className="history-close-button"
                  onClick={() => setSelectedRecord(null)}
                >
                  Close
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

export default BackupHistory
