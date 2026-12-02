import { useEffect, useMemo, useState } from 'react'
import {
  Search,
  Files,
  CheckCircle2,
  AlertTriangle,
  Clock3,
  Filter,
  FileText,
  Eye,
  X,
  Download,
} from 'lucide-react'
import { getBackupFiles } from '../services/api'

const sources = [
  { id: 'INET', name: 'INET Server' },
  { id: 'HQ-01', name: 'HQ Server 1' },
  { id: 'HQ-02', name: 'HQ Server 2' },
  { id: 'CLOUD', name: 'Cloud Backup' },
]

const emptyList = []
const statuses = ['FOUND', 'EMPTY', 'NOT_CONFIGURED', 'UNAVAILABLE']
const validStatuses = new Set(statuses)

function normalizeApiResponse(response) {
  const data = response?.data

  if (
    !data ||
    !Array.isArray(data.files) ||
    !Array.isArray(data.sources) ||
    !Number.isInteger(data.fileCount) ||
    data.fileCount !== data.files.length
  ) {
    throw new Error('Backup Files API returned an invalid response.')
  }

  const normalizedSources = data.sources.map((source) => {
    if (
      !source ||
      typeof source.sourceId !== 'string' ||
      typeof source.sourceName !== 'string' ||
      !validStatuses.has(source.status)
    ) {
      throw new Error('Backup Files API returned an invalid source status.')
    }

    return {
      sourceId: source.sourceId,
      sourceName: source.sourceName,
      status: source.status,
    }
  })
  const sourceStatusById = new Map(
    normalizedSources.map((source) => [source.sourceId, source.status])
  )
  const normalizedFiles = data.files.map((file, index) => {
    if (
      !file ||
      typeof file.fileName !== 'string' ||
      typeof file.extension !== 'string' ||
      typeof file.sourceId !== 'string' ||
      typeof file.sourceName !== 'string' ||
      typeof file.sizeBytes !== 'number' ||
      !Number.isFinite(file.sizeBytes) ||
      file.sizeBytes < 0 ||
      typeof file.modifiedAt !== 'string'
    ) {
      throw new Error('Backup Files API returned an invalid file record.')
    }

    const status = sourceStatusById.get(file.sourceId)

    if (!status || !validStatuses.has(status)) {
      throw new Error('Backup Files API returned a file without source status.')
    }

    return {
      id: `${file.sourceId}-${file.fileName}-${index}`,
      name: file.fileName,
      extension: file.extension,
      sourceId: file.sourceId,
      source: file.sourceName,
      sizeBytes: file.sizeBytes,
      modifiedAt: file.modifiedAt,
      status,
      additionalInfo:
        file.additionalInfo ?? file.details ?? file.metadata ?? null,
    }
  })

  return {
    files: normalizedFiles,
    sources: normalizedSources,
    fileCount: data.fileCount,
  }
}

function getStatusClass(status) {
  if (status === 'FOUND') {
    return 'verified'
  }

  if (status === 'UNAVAILABLE') {
    return 'issue'
  }

  return 'pending'
}

function formatFileSize(sizeBytes) {
  if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return '—'
  }

  const units = [
    { value: 1024 ** 3, label: 'GB' },
    { value: 1024 ** 2, label: 'MB' },
    { value: 1024, label: 'KB' },
  ]
  const unit = units.find((item) => sizeBytes >= item.value)

  if (!unit) {
    return `${Number((sizeBytes / 1024).toFixed(2))} KB`
  }

  const formattedSize = Number((sizeBytes / unit.value).toFixed(2))
  return `${formattedSize} ${unit.label}`
}

function formatModifiedDate(value) {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Bangkok',
  }).format(date)
}

function formatDetailLabel(value) {
  return value
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (character) => character.toUpperCase())
}

function formatDetailValue(value) {
  if (value === null || value === undefined) {
    return '—'
  }

  if (typeof value === 'string' || typeof value === 'number') {
    return String(value)
  }

  return JSON.stringify(value)
}

function BackupChecklist() {
  const [search, setSearch] = useState('')
  const [selectedSourceId, setSelectedSourceId] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('All Status')
  const [selectedFile, setSelectedFile] = useState(null)
  const [downloadNotice, setDownloadNotice] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const [requestResult, setRequestResult] = useState({
    key: null,
    files: [],
    sources: [],
    fileCount: 0,
    error: '',
  })
  const requestKey = `${selectedSourceId}:${retryCount}`

  useEffect(() => {
    let active = true

    getBackupFiles(selectedSourceId)
      .then((response) => {
        if (!active) {
          return
        }

        const result = normalizeApiResponse(response)
        setRequestResult({ key: requestKey, ...result, error: '' })
      })
      .catch((requestError) => {
        if (!active) {
          return
        }

        setRequestResult({
          key: requestKey,
          files: [],
          sources: [],
          fileCount: 0,
          error:
            requestError instanceof Error
              ? requestError.message
              : 'Unable to load backup files.',
        })
      })

    return () => {
      active = false
    }
  }, [requestKey, selectedSourceId])

  const requestIsCurrent = requestResult.key === requestKey
  const loading = !requestIsCurrent
  const error = requestIsCurrent ? requestResult.error : ''
  const files = requestIsCurrent ? requestResult.files : emptyList
  const sourceStatuses = requestIsCurrent ? requestResult.sources : emptyList
  const fileCount = requestIsCurrent ? requestResult.fileCount : 0

  const filteredFiles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()

    return files.filter((file) => {
      const matchesSearch =
        !query ||
        file.name.toLocaleLowerCase().includes(query) ||
        file.source.toLocaleLowerCase().includes(query) ||
        file.extension.toLocaleLowerCase().includes(query)
      const matchesSource =
        !selectedSourceId || file.sourceId === selectedSourceId
      const matchesStatus =
        selectedStatus === 'All Status' || file.status === selectedStatus

      return matchesSearch && matchesSource && matchesStatus
    })
  }, [files, search, selectedSourceId, selectedStatus])

  const foundSources = sourceStatuses.filter(
    (source) => source.status === 'FOUND'
  ).length
  const emptySources = sourceStatuses.filter(
    (source) => source.status === 'EMPTY'
  ).length
  const unavailableSources = sourceStatuses.filter(
    (source) =>
      source.status === 'NOT_CONFIGURED' || source.status === 'UNAVAILABLE'
  ).length
  const hasActiveFilters =
    Boolean(search.trim()) ||
    Boolean(selectedSourceId) ||
    selectedStatus !== 'All Status'

  useEffect(() => {
    if (!selectedFile) {
      return undefined
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSelectedFile(null)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [selectedFile])

  function clearFilters() {
    setSearch('')
    setSelectedSourceId('')
    setSelectedStatus('All Status')
    setDownloadNotice('')
    setSelectedFile(null)
  }

  function showDownloadUnavailable(file) {
    setDownloadNotice(
      `Download is unavailable for ${file.name}: the Backend API provides file metadata only.`
    )
  }

  const additionalInfo =
    selectedFile?.additionalInfo &&
    typeof selectedFile.additionalInfo === 'object' &&
    !Array.isArray(selectedFile.additionalInfo)
      ? Object.entries(selectedFile.additionalInfo)
      : []

  return (
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Checklist</h1>
          <p>
            Review and verify backup files across all registered sources.
          </p>
        </div>

        <div className="checklist-date">
          <Clock3 size={16} />
          <span>
            {loading
              ? 'Loading...'
              : error
                ? 'Backend unavailable'
                : 'Backend Data'}
          </span>
        </div>
      </div>

      <section className="checklist-stats">
        <div className="checklist-stat-card">
          <div className="checklist-stat-icon blue">
            <Files size={21} />
          </div>
          <div>
            <span>Total Files</span>
            <strong>{loading || error ? '—' : fileCount}</strong>
          </div>
        </div>

        <div className="checklist-stat-card">
          <div className="checklist-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Sources Found</span>
            <strong>{loading || error ? '—' : foundSources}</strong>
          </div>
        </div>

        <div className="checklist-stat-card">
          <div className="checklist-stat-icon orange">
            <Clock3 size={21} />
          </div>
          <div>
            <span>Sources Empty</span>
            <strong>{loading || error ? '—' : emptySources}</strong>
          </div>
        </div>

        <div className="checklist-stat-card">
          <div className="checklist-stat-icon red">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Sources Not Ready</span>
            <strong>{loading || error ? '—' : unavailableSources}</strong>
          </div>
        </div>
      </section>

      <section className="dashboard-panel checklist-panel">
        <div className="panel-heading">
          <div>
            <h2>Backup File Records</h2>
            <p>List of files available for backup verification.</p>
          </div>

          <span className="checklist-record-count">
            {filteredFiles.length} Records
          </span>
        </div>

        <div className="checklist-toolbar">
          <div className="checklist-search">
            <Search size={18} />
            <input
              type="search"
              placeholder="Search file name or source..."
              value={search}
              onChange={(event) => {
                setSearch(event.target.value)
                setDownloadNotice('')
              }}
              aria-label="Search files by name or source"
            />
          </div>

          <div className="checklist-filter">
            <Filter size={16} />
            <select
              value={selectedSourceId}
              onChange={(event) => {
                setSelectedSourceId(event.target.value)
                setSelectedFile(null)
                setDownloadNotice('')
              }}
              aria-label="Filter by backup source"
            >
              <option value="">All Sources</option>
              {sources.map((source) => (
                <option key={source.id} value={source.id}>
                  {source.name}
                </option>
              ))}
            </select>
          </div>

          <div className="checklist-filter">
            <select
              value={selectedStatus}
              onChange={(event) => setSelectedStatus(event.target.value)}
              aria-label="Filter by source status"
            >
              <option>All Status</option>
              {statuses.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="secondary-button checklist-clear-button"
            onClick={clearFilters}
            disabled={!hasActiveFilters}
          >
            Clear Filters
          </button>
        </div>

        {downloadNotice && (
          <p className="checklist-download-notice" role="status">
            {downloadNotice}
          </p>
        )}

        <div className="table-wrapper">
          <table className="backup-table checklist-table">
            <thead>
              <tr>
                <th>NO.</th>
                <th>FILE NAME</th>
                <th>EXTENSION</th>
                <th>SOURCE</th>
                <th>SIZE</th>
                <th>LAST MODIFIED</th>
                <th>SOURCE STATUS</th>
                <th>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="8">
                    <div className="checklist-empty" role="status">
                      <Clock3 size={28} />
                      <strong>Loading backup files</strong>
                      <p>Waiting for the Backup Scanner response.</p>
                    </div>
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan="8">
                    <div className="history-error-message" role="alert">
                      <strong>Unable to load backup files</strong>
                      <p>{error}</p>
                      <button
                        type="button"
                        className="secondary-button"
                        onClick={() => setRetryCount((count) => count + 1)}
                      >
                        Retry
                      </button>
                    </div>
                  </td>
                </tr>
              ) : filteredFiles.length > 0 ? (
                filteredFiles.map((file, index) => (
                  <tr key={file.id}>
                    <td>{index + 1}</td>
                    <td>
                      <div className="checklist-file-name">
                        <div className="checklist-file-icon">
                          <FileText size={17} />
                        </div>
                        <span>{file.name}</span>
                      </div>
                    </td>
                    <td>{file.extension}</td>
                    <td>{file.source}</td>
                    <td className="checklist-size">
                      {formatFileSize(file.sizeBytes)}
                    </td>
                    <td>{formatModifiedDate(file.modifiedAt)}</td>
                    <td>
                      <span
                        className={`checklist-status ${getStatusClass(file.status)}`}
                      >
                        <span />
                        {file.status}
                      </span>
                    </td>
                    <td>
                      <div className="checklist-row-actions">
                        <button
                          type="button"
                          className="history-view-button"
                          onClick={() => setSelectedFile(file)}
                        >
                          <Eye size={14} />
                          View
                        </button>
                        <button
                          type="button"
                          className="history-view-button"
                          onClick={() => showDownloadUnavailable(file)}
                        >
                          <Download size={14} />
                          Download
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="8">
                    <div className="checklist-empty">
                      <Files size={28} />
                      <strong>No files found</strong>
                      <p>
                        {files.length === 0
                          ? 'The Backend returned no backup files for the selected Source.'
                          : 'Try changing your search or filters.'}
                      </p>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          className="secondary-button"
                          onClick={clearFilters}
                        >
                          Clear Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="checklist-table-footer">
          <span>
            {loading
              ? 'Loading backup file records'
              : error
                ? 'Backup file records unavailable'
                : `Showing ${filteredFiles.length} of ${fileCount} files`}
          </span>
          <span>Live Backend Scanner data</span>
        </div>
      </section>

      {!loading && !error && (
        <div className="checklist-note">
          <AlertTriangle size={18} />
          <div>
            <strong>Scanner Status</strong>
            <p>
              FOUND indicates that files with supported extensions were found;
              file contents and integrity are not verified. Source statuses:{' '}
              {sourceStatuses.length
                ? sourceStatuses
                    .map((source) => `${source.sourceName}: ${source.status}`)
                    .join(' · ')
                : 'No source status was returned.'}
            </p>
          </div>
        </div>
      )}

      {selectedFile && (
        <div
          className="history-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedFile(null)
            }
          }}
        >
          <section
            className="history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checklist-file-details-title"
          >
            <div className="history-modal-heading">
              <div>
                <h2 id="checklist-file-details-title">File Details</h2>
                <p>{selectedFile.name}</p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedFile(null)}
                aria-label="Close file details"
              >
                <X size={20} />
              </button>
            </div>

            <div className="history-detail-grid">
              <div>
                <span>File Name</span>
                <strong>{selectedFile.name}</strong>
              </div>
              <div>
                <span>Source</span>
                <strong>{selectedFile.source}</strong>
              </div>
              <div>
                <span>Extension</span>
                <strong>{selectedFile.extension}</strong>
              </div>
              <div>
                <span>Size</span>
                <strong>{formatFileSize(selectedFile.sizeBytes)}</strong>
              </div>
              <div>
                <span>Last Modified</span>
                <strong>{formatModifiedDate(selectedFile.modifiedAt)}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{selectedFile.status}</strong>
              </div>
            </div>

            {additionalInfo.length > 0 && (
              <div className="checklist-additional-info">
                <h3>Additional Information</h3>
                <div className="history-detail-grid">
                  {additionalInfo.map(([key, value]) => (
                    <div key={key}>
                      <span>{formatDetailLabel(key)}</span>
                      <strong>{formatDetailValue(value)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              className="history-close-button"
              onClick={() => setSelectedFile(null)}
            >
              Close
            </button>
          </section>
        </div>
      )}
    </div>
  )
}

export default BackupChecklist
