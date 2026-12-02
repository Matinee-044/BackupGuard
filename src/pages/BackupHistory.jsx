import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  History,
  CheckCircle2,
  AlertTriangle,
  Files,
  Eye,
  X,
  CalendarDays,
} from 'lucide-react'

const sourceOptions = [
  'INET Server',
  'HQ Server 1',
  'HQ Server 2',
  'Cloud Backup',
]
const resultOptions = ['Success', 'Warning', 'Failed', 'Running']

const sampleHistory = [
  {
    id: 'BG-20261201-001',
    source: 'INET Server',
    startedAt: '2026-12-01T23:30:15+07:00',
    endedAt: '2026-12-01T23:32:50+07:00',
    durationSeconds: 155,
    totalFiles: 25,
    successfulFiles: 25,
    warningFiles: 0,
    failedFiles: 0,
    result: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'BG-20261201-002',
    source: 'HQ Server 1',
    startedAt: '2026-12-01T23:35:20+07:00',
    endedAt: '2026-12-01T23:37:08+07:00',
    durationSeconds: 108,
    totalFiles: 18,
    successfulFiles: 16,
    warningFiles: 2,
    failedFiles: 0,
    result: 'Warning',
    fileIssues: [
      {
        fileName: 'database-backup.zip',
        status: 'Warning',
        message: 'File checksum differs from the previous verification.',
      },
      {
        fileName: 'logs/archive.tar',
        status: 'Warning',
        message: 'Last modified timestamp is older than expected.',
      },
    ],
    errorMessage: '',
  },
  {
    id: 'BG-20261201-003',
    source: 'HQ Server 2',
    startedAt: '2026-12-01T23:40:10+07:00',
    endedAt: '2026-12-01T23:42:20+07:00',
    durationSeconds: 130,
    totalFiles: 20,
    successfulFiles: 20,
    warningFiles: 0,
    failedFiles: 0,
    result: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'BG-20261201-004',
    source: 'Cloud Backup',
    startedAt: '2026-12-01T23:50:45+07:00',
    endedAt: '2026-12-01T23:53:57+07:00',
    durationSeconds: 192,
    totalFiles: 15,
    successfulFiles: 13,
    warningFiles: 2,
    failedFiles: 0,
    result: 'Warning',
    fileIssues: [
      {
        fileName: 'monthly-report.xlsx',
        status: 'Warning',
        message: 'Cloud copy is older than the source file.',
      },
    ],
    errorMessage: '',
  },
  {
    id: 'BG-20261130-001',
    source: 'INET Server',
    startedAt: '2026-11-30T23:30:15+07:00',
    endedAt: '2026-11-30T23:32:35+07:00',
    durationSeconds: 140,
    totalFiles: 24,
    successfulFiles: 24,
    warningFiles: 0,
    failedFiles: 0,
    result: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'BG-20261130-002',
    source: 'HQ Server 1',
    startedAt: '2026-11-30T22:10:00+07:00',
    endedAt: '2026-11-30T22:10:35+07:00',
    durationSeconds: 35,
    totalFiles: 5,
    successfulFiles: 2,
    warningFiles: 0,
    failedFiles: 3,
    result: 'Failed',
    fileIssues: [
      {
        fileName: 'finance-backup.bak',
        status: 'Failed',
        message: 'The file could not be opened for verification.',
      },
    ],
    errorMessage: 'The scanner stopped after encountering unreadable files.',
  },
  {
    id: 'BG-20261202-001',
    source: 'Cloud Backup',
    startedAt: '2026-12-02T13:40:00+07:00',
    endedAt: null,
    durationSeconds: null,
    totalFiles: 8,
    successfulFiles: 3,
    warningFiles: 0,
    failedFiles: 0,
    result: 'Running',
    fileIssues: [],
    errorMessage: '',
  },
]

function formatDateTime(value) {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value)
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date)
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) {
    return '—'
  }

  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const remainingSeconds = seconds % 60

  return [hours, minutes, remainingSeconds]
    .map((part) => String(part).padStart(2, '0'))
    .join(':')
}

function getSearchableDate(value) {
  if (!value) {
    return ''
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return String(value).toLowerCase()
  }

  return [
    String(value),
    new Intl.DateTimeFormat('en-GB').format(date),
    new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date),
  ]
    .join(' ')
    .toLowerCase()
}

function BackupHistory() {
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState('All Sources')
  const [resultFilter, setResultFilter] = useState('All Results')
  const [selectedRecord, setSelectedRecord] = useState(null)
  const normalizedSearch = search.trim().toLowerCase()

  const filteredHistory = useMemo(() => {
    return sampleHistory.filter((item) => {
      const matchesSearch =
        !normalizedSearch ||
        item.id.toLowerCase().includes(normalizedSearch) ||
        item.source.toLowerCase().includes(normalizedSearch) ||
        getSearchableDate(item.startedAt).includes(normalizedSearch) ||
        getSearchableDate(item.endedAt).includes(normalizedSearch)

      const matchesSource =
        sourceFilter === 'All Sources' || item.source === sourceFilter
      const matchesResult =
        resultFilter === 'All Results' || item.result === resultFilter

      return matchesSearch && matchesSource && matchesResult
    })
  }, [normalizedSearch, sourceFilter, resultFilter])

  useEffect(() => {
    if (!selectedRecord) {
      return undefined
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSelectedRecord(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedRecord])

  const totalScans = sampleHistory.length
  const successfulScans = sampleHistory.filter(
    (item) => item.result === 'Success'
  ).length
  const warningScans = sampleHistory.filter(
    (item) => item.result === 'Warning'
  ).length
  const totalFiles = sampleHistory.reduce(
    (sum, item) => sum + item.totalFiles,
    0
  )

  function clearFilters() {
    setSearch('')
    setSourceFilter('All Sources')
    setResultFilter('All Results')
  }

  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup History</h1>
          <p>
            Review previous backup verification activities and results.
          </p>
        </div>

        <div className="history-date-label">
          <CalendarDays size={16} />
          <span>Scan Records</span>
        </div>
      </div>

      <section className="history-stats">
        <div className="history-stat-card">
          <div className="history-stat-icon blue">
            <History size={21} />
          </div>
          <div>
            <span>Total Scans</span>
            <strong>{totalScans}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Successful</span>
            <strong>{successfulScans}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon orange">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Warnings</span>
            <strong>{warningScans}</strong>
          </div>
        </div>

        <div className="history-stat-card">
          <div className="history-stat-icon purple">
            <Files size={21} />
          </div>
          <div>
            <span>Files Checked</span>
            <strong>{totalFiles}</strong>
          </div>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Scan History Records</h2>
            <p>History of backup verification across all sources.</p>
          </div>

          <span className="history-record-count">
            {filteredHistory.length} Records
          </span>
        </div>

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
            {sourceOptions.map((source) => (
              <option key={source}>{source}</option>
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

        <div className="table-wrapper">
          <table className="backup-table history-table">
            <thead>
              <tr>
                <th>SCAN ID</th>
                <th>SOURCE</th>
                <th>START TIME</th>
                <th>END TIME</th>
                <th>DURATION</th>
                <th>TOTAL FILES</th>
                <th>PROBLEM FILES</th>
                <th>RESULT</th>
                <th>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {filteredHistory.length > 0 ? (
                filteredHistory.map((item) => (
                  <tr key={item.id}>
                    <td className="history-id">{item.id}</td>
                    <td>{item.source}</td>
                    <td>{formatDateTime(item.startedAt)}</td>
                    <td>{formatDateTime(item.endedAt)}</td>
                    <td>{formatDuration(item.durationSeconds)}</td>
                    <td>{item.totalFiles}</td>
                    <td>{item.warningFiles + item.failedFiles}</td>
                    <td>
                      <span
                        className={`history-status ${item.result.toLowerCase()}`}
                      >
                        <span />
                        {item.result}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="history-view-button"
                        onClick={() => setSelectedRecord(item)}
                      >
                        <Eye size={15} />
                        View
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="9">
                    <div className="history-empty">
                      <History size={28} />
                      <strong>No history found</strong>
                      <p>
                        No sample records match this search and filter
                        combination.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="history-footer">
          <span>
            Showing {filteredHistory.length} of {totalScans} sample records
          </span>
          <span>Sample data only — not real scan history</span>
        </div>
      </section>

      <div className="history-note">
        <AlertTriangle size={18} />
        <div>
          <strong>Backend History API Not Available — Sample Data</strong>
          <p>
            The Backend currently provides backup-source status only; it does
            not provide scan history. These records are sample UI data, not
            real scans. History fields are structured for future API records.
          </p>
        </div>
      </div>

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
                <strong>{formatDateTime(selectedRecord.startedAt)}</strong>
              </div>
              <div>
                <span>End Time</span>
                <strong>{formatDateTime(selectedRecord.endedAt)}</strong>
              </div>
              <div>
                <span>Duration</span>
                <strong>{formatDuration(selectedRecord.durationSeconds)}</strong>
              </div>
              <div>
                <span>Total Files</span>
                <strong>{selectedRecord.totalFiles}</strong>
              </div>
              <div>
                <span>Successful Files</span>
                <strong className="history-passed">
                  {selectedRecord.successfulFiles}
                </strong>
              </div>
              <div>
                <span>Warning Files</span>
                <strong className="history-warning-count">
                  {selectedRecord.warningFiles}
                </strong>
              </div>
              <div>
                <span>Failed Files</span>
                <strong className="history-issues">
                  {selectedRecord.failedFiles}
                </strong>
              </div>
            </div>

            <div className="history-modal-result">
              <span>Scan Result</span>
              <span
                className={`history-status ${selectedRecord.result.toLowerCase()}`}
              >
                <span />
                {selectedRecord.result}
              </span>
            </div>

            {selectedRecord.fileIssues.length > 0 ? (
              <div className="history-issue-list">
                <h3>File Issues</h3>
                {selectedRecord.fileIssues.map((issue, index) => (
                  <div
                    className="history-issue-item"
                    key={`${issue.fileName}-${index}`}
                  >
                    <strong>{issue.fileName}</strong>
                    <span className={`history-status ${issue.status.toLowerCase()}`}>
                      <span />
                      {issue.status}
                    </span>
                    <p>{issue.message}</p>
                  </div>
                ))}
              </div>
            ) : selectedRecord.errorMessage ? null : (
              <p className="history-no-details">
                No additional scan details are available for this record.
              </p>
            )}

            {selectedRecord.errorMessage && (
              <div className="history-error-message">
                <strong>Error Message</strong>
                <p>{selectedRecord.errorMessage}</p>
              </div>
            )}

            <button
              type="button"
              className="history-close-button"
              onClick={() => setSelectedRecord(null)}
            >
              Close
            </button>
          </section>
        </div>
      )}
    </div>
  )
}

export default BackupHistory
