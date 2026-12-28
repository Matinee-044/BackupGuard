
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  Clock3,
  FileArchive,
  FileCheck2,
  RefreshCw,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'
import { getRestoreVerification } from '../services/api'

const statusLabels = {
  VALIDATION_PASSED: 'Preliminary check passed',
  FAILED: 'Failed',
  NOT_VERIFIED: 'Unable to verify',
}

function StatusPill({ status, t }) {
  const cls =
    status === 'VALIDATION_PASSED'
      ? 'rv-pill rv-good'
      : status === 'FAILED'
        ? 'rv-pill rv-bad'
        : 'rv-pill rv-wait'

  return (
    <span className={cls}>
      {t(statusLabels[status] || status)}
    </span>
  )
}

async function fetchRestoreVerificationData() {
  const result = await getRestoreVerification()

  if (result.success !== true || !Array.isArray(result.data)) {
    throw new Error(
      result.message || 'Unable to load verification results.'
    )
  }

  return {
    data: result.data,
    summary: result.summary || {
      total: 0,
      passed: 0,
      failed: 0,
      notVerified: 0,
    },
  }
}

export default function RestoreVerification() {
  const { formatBytes, formatNumber, t, localizeTree } = useLanguage()

  const [data, setData] = useState([])
  const [summary, setSummary] = useState({
    total: 0,
    passed: 0,
    failed: 0,
    notVerified: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [source, setSource] = useState('ALL')
  const [status, setStatus] = useState('ALL')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const result = await fetchRestoreVerificationData()
      setData(result.data)
      setSummary(result.summary)
    } catch (e) {
      setError(e.message || 'Unable to connect to the backend.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true

    fetchRestoreVerificationData()
      .then((result) => {
        if (!active) return

        setData(result.data)
        setSummary(result.summary)
      })
      .catch((e) => {
        if (active) {
          setError(e.message || 'Unable to connect to the backend.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const sources = useMemo(
    () => [
      ...new Map(
        data.map((x) => [x.sourceId, x.sourceName])
      ).entries(),
    ],
    [data]
  )

  const filtered = useMemo(
    () =>
      data.filter(
        (x) =>
          (source === 'ALL' || x.sourceId === source) &&
          (status === 'ALL' || x.status === status) &&
          `${x.fileName} ${x.filePath} ${x.sourceName}`
            .toLowerCase()
            .includes(search.toLowerCase())
      ),
    [data, search, source, status]
  )

  return localizeTree(
    <div className="dashboard-content rv-page">
      <div className="page-heading">
        <div>
          <h1>Restore Verification</h1>
          <p>
            Check the basic integrity and availability of backup files
            from OneDrive and Network Share.
          </p>
        </div>

        <button
          className="rv-refresh"
          onClick={load}
          disabled={loading}
        >
          <RefreshCw
            size={16}
            className={loading ? 'rv-spin' : ''}
          />
          Check / Refresh
        </button>
      </div>

      <div className="rv-note">
        <ShieldCheck size={19} />
        <span>
          This is a read-only check. Original files are not modified.
          A passed result does not mean Restore Ready until a recovery
          test succeeds in an isolated environment.
        </span>
      </div>

      <div className="rv-cards">
        <div className="rv-card">
          <FileArchive />
          <span>Total files</span>
          <strong>{formatNumber(summary.total)}</strong>
        </div>

        <div className="rv-card good">
          <CheckCircle2 />
          <span>Preliminary check passed</span>
          <strong>{formatNumber(summary.passed)}</strong>
        </div>

        <div className="rv-card bad">
          <XCircle />
          <span>Failed</span>
          <strong>{formatNumber(summary.failed)}</strong>
        </div>

        <div className="rv-card wait">
          <CircleAlert />
          <span>Unable to verify</span>
          <strong>{formatNumber(summary.notVerified)}</strong>
        </div>
      </div>

      <section className="rv-panel">
        <div className="rv-panel-head">
          <div>
            <h2>Backup files</h2>
            <p>Sorted by latest scan time</p>
          </div>

          <span>
            {formatNumber(filtered.length)} {t('records')}
          </span>
        </div>

        <div className="rv-filters">
          <label className="rv-search">
            <Search size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search file name or path..."
            />
          </label>

          <select
            value={source}
            onChange={(e) => setSource(e.target.value)}
          >
            <option value="ALL">All backup sources</option>
            {sources.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="VALIDATION_PASSED">
              Preliminary check passed
            </option>
            <option value="FAILED">Failed</option>
            <option value="NOT_VERIFIED">Unable to verify</option>
          </select>
        </div>

        {error && <div className="rv-error">{error}</div>}

        {loading ? (
          <div className="rv-empty">
            Checking backup files...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rv-empty">
            <FileCheck2 size={30} />
            <p>No files match the selected filters.</p>
          </div>
        ) : (
          <div className="rv-table-wrap">
            <table className="rv-table">
              <thead>
                <tr>
                  <th>File name</th>
                  <th>Backup source</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th>Details</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((file) => (
                  <tr key={`${file.fileId}-${file.sourceId}`}>
                    <td>
                      <strong>{file.fileName}</strong>
                      <small>{file.filePath}</small>
                    </td>
                    <td>{file.sourceName}</td>
                    <td>{formatBytes(file.sizeBytes)}</td>
                    <td>
                      <StatusPill status={file.status} t={t} />
                    </td>
                    <td>{file.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="rv-footnote">
        <Clock3 size={14} />
        Verification reflects the latest data available when this page
        was opened. Actual restore-test history is not recorded.
      </p>
    </div>
  )
}
