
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
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { getBackupFiles } from '../services/api'
import { useLanguage } from '../i18n/language-context'

const emptyList = []
const statuses = ['FOUND', 'EMPTY', 'NOT_CONFIGURED', 'UNAVAILABLE', 'NOT_SCANNED']
const validStatuses = new Set(statuses)

function getSourceDisplayName(sourceId, sourceName) {
  return sourceId === 'HQ-SHARE' ? 'HQ Backup Share' : sourceName
}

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
      sourceName: getSourceDisplayName(source.sourceId, source.sourceName),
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
      source: getSourceDisplayName(file.sourceId, file.sourceName),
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

function formatFileSize(sizeBytes, formatNumber) {
  if (
    typeof sizeBytes !== 'number' ||
    !Number.isFinite(sizeBytes) ||
    sizeBytes < 0
  ) {
    return '—'
  }

  const units = [
    { value: 1024 ** 3, label: 'GB' },
    { value: 1024 ** 2, label: 'MB' },
    { value: 1024, label: 'KB' },
  ]

  const unit = units.find((item) => sizeBytes >= item.value)

  if (!unit) {
    return `${formatNumber(sizeBytes / 1024, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    })} KB`
  }

  const formattedSize = formatNumber(sizeBytes / unit.value, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })

  return `${formattedSize} ${unit.label}`
}

function formatModifiedDate(value, formatDate) {
  if (!value) {
    return '—'
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return formatDate(date, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function getModifiedTimestamp(value) {
  if (!value) {
    return null
  }

  const timestamp = new Date(value).getTime()

  return Number.isNaN(timestamp) ? null : timestamp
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
  const { localizeTree, formatDate, formatNumber } = useLanguage()

  const [search, setSearch] = useState('')
  const [selectedSourceId, setSelectedSourceId] = useState('')
  const [selectedStatus, setSelectedStatus] = useState('All Status')
  const [selectedFile, setSelectedFile] = useState(null)
  const [retryCount, setRetryCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(1)
  const pageSize = 10

  // Default: newest modified date first
  const [sortDirection, setSortDirection] = useState('desc')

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

        setRequestResult({
          key: requestKey,
          ...result,
          error: '',
        })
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
  const sourceStatuses = requestIsCurrent
    ? requestResult.sources
    : emptyList
  const fileCount = requestIsCurrent ? requestResult.fileCount : 0

  const filteredFiles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()

    const filtered = files.filter((file) => {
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

    return [...filtered].sort((a, b) => {
      const dateA = getModifiedTimestamp(a.modifiedAt)
      const dateB = getModifiedTimestamp(b.modifiedAt)

      // Put records without a valid date at the bottom
      if (dateA === null && dateB === null) return 0
      if (dateA === null) return 1
      if (dateB === null) return -1

      return sortDirection === 'desc'
        ? dateB - dateA
        : dateA - dateB
    })
  }, [
    files,
    search,
    selectedSourceId,
    selectedStatus,
    sortDirection,
  ])

  // Show only 10 records at a time while keeping search and filters
  // applied to the complete file list.
  const totalPages = Math.max(1, Math.ceil(filteredFiles.length / pageSize))
  const safeCurrentPage = Math.min(currentPage, totalPages)
  const pageStartIndex = (safeCurrentPage - 1) * pageSize
  const paginatedFiles = filteredFiles.slice(
    pageStartIndex,
    pageStartIndex + pageSize
  )

  useEffect(() => {
    setCurrentPage(1)
  }, [search, selectedSourceId, selectedStatus, sortDirection])

  const foundSources = sourceStatuses.filter(
    (source) => source.status === 'FOUND'
  ).length

  // Only show sources that currently contain backup files.
  const availableSources = sourceStatuses.filter(
    (source) => source.status === 'FOUND'
  )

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
    setSelectedFile(null)
  }

  function toggleSortDirection() {
    setSortDirection((current) =>
      current === 'desc' ? 'asc' : 'desc'
    )
  }


  const additionalInfo =
    selectedFile?.additionalInfo &&
    typeof selectedFile.additionalInfo === 'object' &&
    !Array.isArray(selectedFile.additionalInfo)
      ? Object.entries(selectedFile.additionalInfo)
      : []

  return localizeTree(
    <div className="dashboard-content">
      <div className="page-heading">
        <div>
          <h1>Backup Checklist</h1>
          <p>
            Review and verify backup files across all registered sources.
          </p>
        </div>

      </div>

      <section className="checklist-stats">
        <div className="checklist-stat-card">
          <div className="checklist-stat-icon blue">
            <Files size={21} />
          </div>
          <div>
            <span>Total Files</span>
            <strong>
              {loading || error ? '—' : formatNumber(fileCount)}
            </strong>
          </div>
        </div>

        <div className="checklist-stat-card">
          <div className="checklist-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Sources Found</span>
            <strong>
              {loading || error ? '—' : formatNumber(foundSources)}
            </strong>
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
            {loading || error
              ? '—'
              : `Showing ${formatNumber(filteredFiles.length === 0 ? 0 : pageStartIndex + 1)}-${formatNumber(Math.min(pageStartIndex + pageSize, filteredFiles.length))} of ${formatNumber(filteredFiles.length)} files`}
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
                          }}
              aria-label="Filter by backup source"
            >
              <option value="">All Sources</option>

              {availableSources.map((source) => (
                <option key={source.sourceId} value={source.sourceId}>
                  {source.sourceName}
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


        <div className="table-wrapper">
          <table className="backup-table checklist-table">
            <thead>
              <tr>
                <th>NO.</th>
                <th>FILE NAME</th>
                <th>EXTENSION</th>
                <th>SOURCE</th>
                <th>SIZE</th>

                <th>
                  <button
                    type="button"
                    onClick={toggleSortDirection}
                    className="checklist-sort-button"
                    title={
                      sortDirection === 'desc'
                        ? 'Currently newest first. Click to show oldest first.'
                        : 'Currently oldest first. Click to show newest first.'
                    }
                    aria-label="Sort by Last Modified"
                  >
                    LAST MODIFIED

                    {sortDirection === 'desc' ? (
                      <ArrowDown size={14} />
                    ) : sortDirection === 'asc' ? (
                      <ArrowUp size={14} />
                    ) : (
                      <ArrowUpDown size={14} />
                    )}
                  </button>
                </th>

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
                        onClick={() =>
                          setRetryCount((count) => count + 1)
                        }
                      >
                        Retry
                      </button>
                    </div>
                  </td>
                </tr>
              ) : filteredFiles.length > 0 ? (
                paginatedFiles.map((file, index) => (
                  <tr key={file.id}>
                    <td>{formatNumber(pageStartIndex + index + 1)}</td>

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
                      {formatFileSize(file.sizeBytes, formatNumber)}
                    </td>

                    <td>
                      {formatModifiedDate(file.modifiedAt, formatDate)}
                    </td>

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
            Sorted by Last Modified: {sortDirection === 'desc' ? 'Newest First' : 'Oldest First'}
          </span>

          {!loading && !error && filteredFiles.length > 0 && (
            <div className="checklist-pagination" aria-label="Backup file pages" style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
              <span className="checklist-pagination-info" style={{ color: '#64748B', marginRight: 6 }}>
                Page {formatNumber(safeCurrentPage)} of {formatNumber(totalPages)}
              </span>
              <button
                type="button"
                className="checklist-page-button"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, padding: '6px 11px', border: '1px solid #DCE3ED', borderRadius: 7, background: '#FFFFFF', color: '#356AE6', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                disabled={safeCurrentPage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft size={15} />
                Previous
              </button>
              <button
                type="button"
                className="checklist-page-button"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 32, padding: '6px 11px', border: '1px solid #DCE3ED', borderRadius: 7, background: '#FFFFFF', color: '#356AE6', fontSize: 11, fontWeight: 600, cursor: 'pointer' }}
                onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                disabled={safeCurrentPage >= totalPages}
                aria-label="Next page"
              >
                Next
                <ChevronRight size={15} />
              </button>
            </div>
          )}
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
                    .map(
                      (source) =>
                        `${source.sourceName}: ${source.status}`
                    )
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
                <strong>
                  {formatFileSize(selectedFile.sizeBytes, formatNumber)}
                </strong>
              </div>

              <div>
                <span>Last Modified</span>
                <strong>
                  {formatModifiedDate(selectedFile.modifiedAt, formatDate)}
                </strong>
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
