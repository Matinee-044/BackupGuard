import { useEffect, useMemo, useState } from 'react'
import {
  FileText,
  FileSpreadsheet,
  Download,
  Search,
  CalendarDays,
  CheckCircle2,
  AlertTriangle,
  Files,
  Printer,
  X,
  RefreshCw,
  Clock,
} from 'lucide-react'
import { useLanguage } from '../i18n/language-context'
import { parseApiDate } from '../utils/dateTime'

const API_BASE =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/backup'

const scanStatusOptions = ['Success', 'Partial', 'Failed', 'Running']
const sourceResultOptions = ['Success', 'Failed', 'Running']

function formatReportDate(value, locale = 'en-GB') {
  if (!value) return '—'
  const date = parseApiDate(value)
  if (!date) return String(value)

  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

function getSearchableDate(value, locale) {
  if (!value) return ''
  const date = parseApiDate(value)
  if (!date) return String(value).toLowerCase()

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

function escapeXml(value) {
  return String(value ?? '').replace(/[<>&'"]/g, (character) => {
    const entities = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      "'": '&apos;',
      '"': '&quot;',
    }

    return entities[character]
  })
}

function createExcelCell(value, type = 'String', style = '') {
  const styleAttribute = style ? ` ss:StyleID="${style}"` : ''
  return `<ss:Cell${styleAttribute}><ss:Data ss:Type="${type}">${escapeXml(value)}</ss:Data></ss:Cell>`
}

function normalizeSizeMonitoring(sizeMonitoring) {
  if (!sizeMonitoring || sizeMonitoring.hasData !== true) {
    return {
      hasData: false,
      totalGroups: null,
      normalGroups: null,
      warningGroups: null,
      insufficientGroups: null,
      alertCount:
        sizeMonitoring?.alertCount === null ||
        sizeMonitoring?.alertCount === undefined
          ? null
          : Number(sizeMonitoring.alertCount),
    }
  }

  return {
    hasData: true,
    totalGroups: Number(sizeMonitoring.totalGroups || 0),
    normalGroups: Number(sizeMonitoring.normalGroups || 0),
    warningGroups: Number(sizeMonitoring.warningGroups || 0),
    insufficientGroups: Number(sizeMonitoring.insufficientGroups || 0),
    alertCount:
      sizeMonitoring.alertCount === null ||
      sizeMonitoring.alertCount === undefined
        ? 0
        : Number(sizeMonitoring.alertCount),
  }
}

function getBangkokDateKey(value) {
  if (!value) return ''

  // MySQL DATETIME values commonly arrive as "YYYY-MM-DD HH:mm:ss" or
  // "YYYY-MM-DDTHH:mm:ss" without a timezone. Treat their calendar date as
  // the stored report date instead of letting the browser shift it by UTC.
  if (typeof value === 'string') {
    const mysqlDateTime = value.match(/^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?)?$/)
    if (mysqlDateTime) return mysqlDateTime[1]
  }

  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((entry) => entry.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function normalizeReport(item) {
  return {
    id: item.id || `BG-UNKNOWN-${item.scanId}-${item.sourceId}`,
    scanResultId: item.scanResultId,
    scanId: item.scanId,
    date: item.startedAt || item.endedAt || item.scannedAt,
    source: item.source || item.sourceId || 'Unknown source',
    sourceId: item.sourceId,
    overallStatus: item.overallStatus || null,
    sourceResultStatus: item.sourceResultStatus || 'Running',
    sourceStatus: item.sourceStatus || 'UNAVAILABLE',
    totalFiles: Number(item.totalFiles ?? 0),
    // Only use a database count when the API explicitly provides one.
    databaseCount:
      item.databaseCount === null || item.databaseCount === undefined
        ? item.database_count === null || item.database_count === undefined
          ? null
          : Number(item.database_count)
        : Number(item.databaseCount),
    // Database size must come from an explicit database-size field, never file totals.
    databaseSizeGB:
      item.databaseSizeGB === null || item.databaseSizeGB === undefined
        ? item.database_size_gb === null || item.database_size_gb === undefined
          ? null
          : Number(item.database_size_gb)
        : Number(item.databaseSizeGB),
    totalSizeBytes:
      item.totalSizeBytes === null || item.totalSizeBytes === undefined
        ? null
        : Number(item.totalSizeBytes),
    errorMessage: item.errorMessage || '',
    durationSeconds:
      item.durationSeconds === null || item.durationSeconds === undefined
        ? null
        : Number(item.durationSeconds),
    sizeMonitoring: normalizeSizeMonitoring(item.sizeMonitoring),
  }
}

function getStatusBadgeClass(status) {
  const normalized = String(status || '').toLowerCase()

  if (normalized === 'success' || normalized === 'found') {
    return 'success'
  }

  if (normalized === 'partial' || normalized === 'empty' || normalized === 'not_configured') {
    return 'partial'
  }

  if (normalized === 'failed' || normalized === 'unavailable') {
    return 'failed'
  }

  return 'running'
}

function Reports() {
  const { localizeTree, locale, t, formatNumber, formatBytes } =
    useLanguage()
  const [reportState, setReportState] = useState({
    reports: [],
    summary: null,
    sourceOptions: [],
    total: 0,
    loading: true,
    error: '',
  })
  const [reloadCount, setReloadCount] = useState(0)
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState('All Sources')
  const [scanStatusFilter, setScanStatusFilter] = useState('All Scan Statuses')
  const [sourceResultFilter, setSourceResultFilter] =
    useState('All Source Results')
  const [selectedReport, setSelectedReport] = useState(null)
  const [detailFiles, setDetailFiles] = useState([])
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [exportFeedback, setExportFeedback] = useState(null)
  const [exportDateFrom, setExportDateFrom] = useState('')
  const [exportDateTo, setExportDateTo] = useState('')

  useEffect(() => {
    let active = true

    async function fetchReports() {
      try {
        const response = await fetch(`${API_BASE}/reports?limit=500&offset=0`)

        if (!response.ok) {
          throw new Error(`Server returned ${response.status}`)
        }

        const result = await response.json()

        if (!result.success) {
          throw new Error(result.message || 'Unable to load report history')
        }

        // The API allows up to 500 rows per request. Fetch later pages too
        // so date-based exports do not silently omit older records.
        const allRows = Array.isArray(result.data) ? [...result.data] : []
        const totalRows = Number(result.total ?? allRows.length)
        const pageSize = 500

        for (let offset = allRows.length; offset < totalRows; offset += pageSize) {
          const pageResponse = await fetch(
            `${API_BASE}/reports?limit=${pageSize}&offset=${offset}`,
          )
          if (!pageResponse.ok) {
            throw new Error(`Server returned ${pageResponse.status} while loading report page ${Math.floor(offset / pageSize) + 1}`)
          }
          const pageResult = await pageResponse.json()
          if (!pageResult.success || !Array.isArray(pageResult.data)) {
            throw new Error(pageResult.message || 'Unable to load all report records')
          }
          if (pageResult.data.length === 0) break
          allRows.push(...pageResult.data)
        }

        if (!active) return

        setReportState({
          reports: allRows.map(normalizeReport),
          summary: result.summary || null,
          sourceOptions: Array.isArray(result.sourceOptions)
            ? result.sourceOptions
            : [],
          total: totalRows,
          loading: false,
          error: '',
        })
      } catch (err) {
        if (!active) return

        console.error('Unable to load reports:', err)
        setReportState({
          reports: [],
          summary: null,
          sourceOptions: [],
          total: 0,
          loading: false,
          error: err.message || 'Unable to connect to the BackupGuard server',
        })
      }
    }

    fetchReports()

    return () => {
      active = false
    }
  }, [reloadCount])

  useEffect(() => {
    if (!selectedReport) return undefined

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSelectedReport(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedReport])

  function reloadReports() {
    setReportState((current) => ({
      ...current,
      loading: true,
      error: '',
    }))
    setReloadCount((count) => count + 1)
  }

  const { reports, summary, sourceOptions, total, loading, error } = reportState

  const availableSources = useMemo(() => {
    const names = new Set(
      sourceOptions.map((item) => item.sourceName).filter(Boolean),
    )

    for (const report of reports) {
      if (report.source) {
        names.add(report.source)
      }
    }

    return [...names]
  }, [sourceOptions, reports])

  const normalizedSearch = search.trim().toLowerCase()

  const filteredReports = useMemo(() => {
    return reports.filter((report) => {
      const matchesSearch =
        !normalizedSearch ||
        report.id.toLowerCase().includes(normalizedSearch) ||
        report.source.toLowerCase().includes(normalizedSearch) ||
        String(report.overallStatus || '')
          .toLowerCase()
          .includes(normalizedSearch) ||
        report.sourceResultStatus.toLowerCase().includes(normalizedSearch) ||
        getSearchableDate(report.date, locale).includes(normalizedSearch)

      const matchesSource =
        sourceFilter === 'All Sources' || report.source === sourceFilter

      const matchesScanStatus =
        scanStatusFilter === 'All Scan Statuses' ||
        report.overallStatus === scanStatusFilter

      const matchesSourceResult =
        sourceResultFilter === 'All Source Results' ||
        report.sourceResultStatus === sourceResultFilter

      return (
        matchesSearch &&
        matchesSource &&
        matchesScanStatus &&
        matchesSourceResult
      )
    })
  }, [
    reports,
    normalizedSearch,
    sourceFilter,
    scanStatusFilter,
    sourceResultFilter,
    locale,
  ])

  async function handleViewReport(report) {
    setSelectedReport(report)
    setDetailFiles([])
    setDetailError('')
    setDetailLoading(true)

    try {
      const response = await fetch(
        `${API_BASE}/reports/${report.scanResultId}`,
      )

      if (!response.ok) {
        throw new Error(`Server returned ${response.status}`)
      }

      const result = await response.json()

      if (!result.success || !result.data) {
        throw new Error(result.message || 'Unable to load report details')
      }

      const normalizedDetail = normalizeReport(result.data)
      const files = Array.isArray(result.data.files) ? result.data.files : []

      setDetailFiles(files)
      setSelectedReport((current) =>
        current?.scanResultId === report.scanResultId
          ? normalizedDetail
          : current,
      )
    } catch (err) {
      console.error('Unable to load report details:', err)
      setDetailFiles([])
      setDetailError(err.message || 'Unable to load report details')
    } finally {
      setDetailLoading(false)
    }
  }

  function clearFilters() {
    setSearch('')
    setSourceFilter('All Sources')
    setScanStatusFilter('All Scan Statuses')
    setSourceResultFilter('All Source Results')
  }

  function formatSummaryMetric(value) {
    if (loading || error) return '—'
    if (value === null || value === undefined) return t('No data')
    return formatNumber(value)
  }

  const exportReports = useMemo(() => {
    return reports.filter((report) => {
      const dateKey = getBangkokDateKey(report.date)
      if (!dateKey) return false
      if (exportDateFrom && dateKey < exportDateFrom) return false
      if (exportDateTo && dateKey > exportDateTo) return false
      return true
    })
  }, [reports, exportDateFrom, exportDateTo])

  const checklistDays = useMemo(() => {
    const grouped = new Map()
    for (const report of exportReports) {
      const key = getBangkokDateKey(report.date)
      if (!key) continue
      if (!grouped.has(key)) grouped.set(key, [])
      grouped.get(key).push(report)
    }
    return [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [exportReports])

  const totalScans = summary?.totalScans ?? 0
  const totalSourceResults = summary?.totalSourceResults ?? 0
  const hasAnyScanReports = totalScans > 0 || totalSourceResults > 0
  const sizeMonitoringSummary = summary?.sizeMonitoring || null
  const hasGroupMonitoringData = sizeMonitoringSummary?.hasData === true

  function previewReport() {
    // Preview and PDF export share the same report template and data.
    exportPDF({ previewOnly: true })
  }

  function exportExcel() {
    let downloadUrl = ''
    let link

    try {
      const headers = [
        'DATE',
        'SOURCE',
        'VERIFY BACKUP',
        'NO. (NUMBER OF BACKUP FILES)',
        'SIZE (BACKUP SIZE IN GB)',
        'REMARK',
      ]

      const rows = exportReports.map((report) => [
        getBangkokDateKey(report.date),
        report.source,
        report.sourceResultStatus === 'Success' ? 'PASS' : 'FAIL',
        report.totalFiles ?? 0,
        report.totalSizeBytes === null || report.totalSizeBytes === undefined
          ? '—'
          : Number((report.totalSizeBytes / (1024 ** 3)).toFixed(3)),
        report.errorMessage || report.sourceResultStatus,
      ])

      // Excel 2003 XML Spreadsheet format. Date is deliberately exported as
      // text and columns have explicit widths, preventing Excel's #### display.
      const columns = [105, 190, 125, 190, 175, 220]
        .map((width) => `<ss:Column ss:Width="${width}"/>`)
        .join('')
      const headerRow = `<ss:Row>${headers.map((value) => createExcelCell(value, 'String', 'Header')).join('')}</ss:Row>`
      const dataRows = rows.map((row) => `<ss:Row>${row.map((value, index) => {
        const type = index === 3 || index === 4 ? 'Number' : 'String'
        return createExcelCell(value, type)
      }).join('')}</ss:Row>`).join('')

      const spreadsheet = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<?mso-application progid="Excel.Sheet"?>',
        '<ss:Workbook xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns="urn:schemas-microsoft-com:office:excel">',
        '<ss:Styles><ss:Style ss:ID="Header"><ss:Font ss:Bold="1"/><ss:Interior ss:Color="#D9E7FF" ss:Pattern="Solid"/></ss:Style></ss:Styles>',
        '<ss:Worksheet ss:Name="Backup Checklist"><ss:Table ss:ExpandedColumnCount="6">',
        columns,
        headerRow,
        dataRows,
        '</ss:Table></ss:Worksheet></ss:Workbook>',
      ].join('')

      const blob = new Blob([spreadsheet], {
        type: 'application/vnd.ms-excel;charset=utf-8',
      })
      downloadUrl = URL.createObjectURL(blob)
      link = document.createElement('a')
      link.href = downloadUrl
      link.download = 'BackupGuard_Backup_Checklist.xls'
      document.body.appendChild(link)
      link.click()

      setExportFeedback({
        type: 'success',
        message: `Exported ${exportReports.length} records for ${checklistDays.length} date(s).`,
      })
    } catch (err) {
      console.error('Unable to export Excel report:', err)
      setExportFeedback({
        type: 'error',
        message: t('Excel export failed. Please try again.'),
      })
    } finally {
      link?.remove()
      if (downloadUrl) {
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
    }
  }

  function exportPDF({ previewOnly = false } = {}) {
    if (exportReports.length === 0) {
      setExportFeedback({ type: 'error', message: 'No records found for the selected date range.' })
      return
    }

    const printWindow = window.open('', '_blank', 'width=1100,height=800')
    if (!printWindow) {
      setExportFeedback({
        type: 'error',
        message: 'The PDF window was blocked. Please allow pop-ups for BackupGuard and try again.',
      })
      return
    }

    const companyLogo = 'data:image/png;base64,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'

    const safe = (value) => String(value ?? '—').replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character])
    const rangeLabel = exportDateFrom || exportDateTo
      ? `${exportDateFrom || 'All dates'} – ${exportDateTo || exportDateFrom}`
      : 'All available backup dates'
    const generatedAt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short',
    }).format(new Date())

    const daySections = checklistDays.map(([day, dayReports], index) => `
      <section class="day-section ${index > 0 ? 'new-page' : ''}">
        <div class="day-heading"><span class="day-dot"></span><h2>Backup records</h2><strong>${safe(day)}</strong></div>
        <table>
          <thead><tr><th class="source">BACKUP SOURCE</th><th>VERIFY BACKUP</th><th>NO. (NUMBER OF BACKUP FILES)</th><th>SIZE (BACKUP SIZE IN GB)</th><th class="remark">REMARK</th></tr></thead>
          <tbody>${dayReports.map((report) => {
            const success = report.sourceResultStatus === 'Success'
            const size = report.totalSizeBytes === null || report.totalSizeBytes === undefined ? '—' : (report.totalSizeBytes / (1024 ** 3)).toFixed(3)
            const remark = report.errorMessage || report.sourceResultStatus || '—'
            return `<tr>
              <td class="source"><strong>${safe(report.source)}</strong><small>${safe(report.id)}</small></td>
              <td><span class="status ${success ? 'ok' : 'not-ok'}">${success ? '✓ VERIFIED' : '✕ ' + safe(report.sourceResultStatus)}</span></td>
              <td class="number">${safe(report.totalFiles ?? 0)}</td>
              <td class="number">${safe(size)}</td>
              <td class="remark">${safe(remark)}</td>
            </tr>`
          }).join('')}</tbody>
        </table>
        <div class="day-summary"><span>${dayReports.length} source record${dayReports.length === 1 ? '' : 's'}</span><span>${dayReports.filter((r) => r.sourceResultStatus === 'Success').length} verified</span></div>
      </section>`).join('')

    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8" />
      <title>Backup Checklist</title><style>
      @page{size:A4 landscape;margin:13mm}
      *{box-sizing:border-box}body{margin:0;color:#17243a;font-family:Arial,Helvetica,sans-serif;background:#fff;font-size:11px}
      .topline{display:none}
      header{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:18px;border-bottom:2px solid #174d7e;padding:0 0 12px;margin-bottom:18px}
      .brand{display:flex;align-items:center;gap:12px;min-width:0}.brand-logo{width:54px;height:58px;object-fit:contain;display:block;flex:none}.brand-name{font-size:17px;font-weight:800;letter-spacing:.6px;color:#174d7e;line-height:1.15}.brand-tagline{font-size:8px;color:#5e6874;margin-top:5px;letter-spacing:.15px}.company-details{text-align:right;color:#35465a;font-size:8px;line-height:1.55}.company-details strong{font-size:10px;color:#243e59;letter-spacing:.2px}.company-details a{color:#174d7e;text-decoration:none}.doc-meta{grid-column:1/-1;text-align:right;color:#66758a;font-size:8px;line-height:1.5;margin-top:-6px}.title{text-align:center;margin:0 0 5px;font-size:23px;letter-spacing:2px;color:#183b5c}.subtitle{text-align:center;color:#68788b;margin:0 0 18px;font-size:10px}
      .info{display:flex;justify-content:space-between;gap:12px;margin:0 0 18px}.info-card{border:1px solid #d9e4ef;border-radius:7px;padding:9px 12px;flex:1;background:#f7fafd}.info-card label{display:block;color:#718096;font-size:8px;text-transform:uppercase;letter-spacing:.7px;margin-bottom:4px}.info-card strong{font-size:11px;color:#233c56}
      .day-section{margin:0 0 22px;break-inside:avoid}.day-heading{display:flex;align-items:center;gap:8px;margin:0 0 9px}.day-dot{width:8px;height:8px;border-radius:50%;background:#1684bd}.day-heading h2{font-size:12px;margin:0;color:#244967}.day-heading strong{margin-left:auto;background:#eaf3fa;color:#174d7e;border-radius:5px;padding:5px 9px;font-size:10px}
      table{width:100%;border-collapse:collapse;border:1px solid #cbd7e3}thead{display:table-header-group}th{background:#eaf2f9;color:#244967;font-size:8px;letter-spacing:.5px;padding:9px 8px;border:1px solid #cbd7e3;text-align:center}td{padding:10px 8px;border:1px solid #d7e0e9;text-align:center;font-size:10px}tbody tr:nth-child(even){background:#f8fafc}.source{text-align:left;width:22%}.source small{display:block;color:#8290a0;font-size:8px;margin-top:3px}.remark{text-align:left;width:28%;color:#58677a}.number{font-variant-numeric:tabular-nums;font-weight:700}.status{display:inline-block;border-radius:20px;padding:5px 8px;font-size:8px;font-weight:700;white-space:nowrap}.status.ok{color:#087443;background:#e4f5ec}.status.not-ok{color:#a13c32;background:#fff0ed}.day-summary{display:flex;justify-content:flex-end;gap:16px;color:#748397;font-size:8px;padding:7px 2px}
      footer{border-top:1px solid #d4dee8;margin-top:26px;padding-top:12px;color:#66758a;font-size:9px}.signatures{display:flex;justify-content:space-between;margin-top:32px;color:#334b63}.signatures span{width:30%;border-top:1px solid #8795a5;padding-top:7px;text-align:center}.note{margin-top:12px;color:#7a8797;font-size:8px;line-height:1.5}.new-page{break-before:page}.footer-line{display:flex;justify-content:space-between;margin-top:16px;padding-top:8px;border-top:1px solid #e0e7ef;font-size:8px;color:#8793a2}
      @media screen{body{padding:24px;background:#f2f5f9}.sheet{max-width:1100px;margin:auto;background:white;padding:28px;box-shadow:0 8px 30px #1c35501a;border-radius:8px}}
      @media print{.sheet{padding:0;box-shadow:none}.topline{print-color-adjust:exact;-webkit-print-color-adjust:exact}.brand-logo,th,.info-card,.day-heading strong,.status{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
      </style></head><body><main class="sheet"><div class="topline"></div>
      <header>
        <div class="brand"><img class="brand-logo" src="${companyLogo}" alt="Southland Rubber company logo" /><div><div class="brand-name">SOUTHLAND RUBBER</div><div class="brand-tagline">Think Good, Better Will Follow</div></div></div>
        <div class="company-details"><strong>SOUTHLAND RUBBER CO., LTD.</strong><br/>55 Rajyindee Road, Hatyai<br/>Songkhla 90110, Thailand<br/>TEL. (074) 234 505, (074) 342 742<br/><a href="https://www.southlandholding.com">www.southlandholding.com</a><br/>TAX ID: 0905529000152</div>
        <div class="doc-meta">BACKUPGUARD · Generated: ${safe(generatedAt)}</div>
      </header>
      <h1 class="title">BACKUP CHECKLIST</h1><p class="subtitle">Backup verification summary by source and date</p>
      <div class="info"><div class="info-card"><label>Report period</label><strong>${safe(rangeLabel)}</strong></div><div class="info-card"><label>Total records</label><strong>${exportReports.length} source records</strong></div><div class="info-card"><label>Verified</label><strong>${exportReports.filter((r) => r.sourceResultStatus === 'Success').length} successful records</strong></div><div class="info-card"><label>Dates covered</label><strong>${checklistDays.length} days</strong></div></div>
      ${daySections}
      <footer><div><strong>Remarks / Note</strong><br/>✓ = VERIFY BACKUP · NO. = NUMBER OF BACKUP FILES · SIZE = TOTAL BACKUP FILE SIZE (GB). These values represent the file count and total size recorded by BackupGuard for each source scan; a dash (—) means the value is not available.</div></footer>
      </main><script>${previewOnly ? '' : "setTimeout(async()=>{try{if(document.fonts&&document.fonts.ready)await document.fonts.ready;const imgs=[...document.images];await Promise.all(imgs.map(img=>img.decode?img.decode().catch(()=>{}):Promise.resolve()));window.focus();window.print()}catch(e){window.focus();window.print()}},900);window.addEventListener('afterprint',()=>window.close());"}</script></body></html>`

    printWindow.document.open()
    printWindow.document.write(html)
    printWindow.document.close()
    setExportFeedback(previewOnly
      ? { type: 'success', message: 'Report preview opened using the same layout as Export PDF.' }
      : { type: 'info', message: 'A formatted checklist has opened. Choose “Save as PDF” in the print dialog.' })
  }

  return localizeTree(
    <div className="dashboard-content reports-page">
      {/* Page Heading */}
      <div className="page-heading">
        <div>
          <h1>Reports</h1>
          <p>Review backup verification results and generate reports.</p>
        </div>

        <div className="reports-date-label">
          <CalendarDays size={16} />
          <span>Report Center</span>
        </div>
      </div>

      {error && (
        <div
          className="reports-error-message"
          role="alert"
          style={{ marginTop: 0, marginBottom: 20 }}
        >
          <strong>Unable to load reports</strong>
          <p>{error}</p>
        </div>
      )}

      {/* Summary Cards */}
      <section className="reports-stats">
        <div className="reports-stat-card">
          <div className="reports-stat-icon blue">
            <FileText size={21} />
          </div>
          <div>
            <span>Source Scan Reports</span>
            <strong>
              {hasAnyScanReports
                ? formatSummaryMetric(totalSourceResults)
                : formatSummaryMetric(null)}
            </strong>
            <small>
              {loading || error
                ? '—'
                : hasAnyScanReports
                  ? `${formatNumber(totalScans)} ${t('scans')}`
                  : 'No scans recorded yet'}
            </small>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon purple">
            <Files size={21} />
          </div>
          <div>
            <span>Files Discovered</span>
            <strong>{formatSummaryMetric(summary?.totalFilesDiscovered)}</strong>
            <small>Files discovered across source scans</small>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Normal Groups</span>
            <strong>
              {formatSummaryMetric(
                hasGroupMonitoringData
                  ? sizeMonitoringSummary.normalGroups
                  : null,
              )}
            </strong>
            <small>Size checks within 20% threshold</small>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon orange">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Warning Groups</span>
            <strong>
              {formatSummaryMetric(
                hasGroupMonitoringData
                  ? sizeMonitoringSummary.warningGroups
                  : null,
              )}
            </strong>
            <small>Size checks exceeding 20% change</small>
          </div>
        </div>
      </section>

      {/* Scan & Size Monitoring Summary */}
      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Scan &amp; Size Monitoring Summary</h2>
            <p>Summary of records returned by the BackupGuard database.</p>
          </div>
        </div>

        <div className="reports-summary-grid">
          <div className="reports-summary-block">
            <h3>Overall Scans (backup_scans)</h3>
            {loading || error ? (
              <p className="reports-summary-note">—</p>
            ) : totalScans === 0 ? (
              <p className="reports-summary-note">No scans recorded yet</p>
            ) : (
              <div className="reports-summary-badges">
                <span className="reports-result success">
                  <span />
                  {t('Success')}: {formatNumber(summary.scanStatusCounts.success)}
                </span>
                <span className="reports-result partial">
                  <span />
                  {t('Partial')}: {formatNumber(summary.scanStatusCounts.partial)}
                </span>
                <span className="reports-result failed">
                  <span />
                  {t('Failed')}: {formatNumber(summary.scanStatusCounts.failed)}
                </span>
                <span className="reports-result running">
                  <span />
                  {t('Running')}: {formatNumber(summary.scanStatusCounts.running)}
                </span>
              </div>
            )}

            <h3 style={{ marginTop: 16 }}>
              Source Results (backup_scan_results)
            </h3>
            {loading || error ? (
              <p className="reports-summary-note">—</p>
            ) : totalSourceResults === 0 ? (
              <p className="reports-summary-note">No data</p>
            ) : (
              <div className="reports-summary-badges">
                <span className="reports-result success">
                  <span />
                  {t('Success')}:{' '}
                  {formatNumber(summary.sourceResultCounts.success)}
                </span>
                <span className="reports-result failed">
                  <span />
                  {t('Failed')}:{' '}
                  {formatNumber(summary.sourceResultCounts.failed)}
                </span>
                <span className="reports-result running">
                  <span />
                  {t('Running')}:{' '}
                  {formatNumber(summary.sourceResultCounts.running)}
                </span>
              </div>
            )}
          </div>

          <div className="reports-summary-block">
            <h3>Size Monitoring (backup_size_checks, group level)</h3>
            {loading || error ? (
              <p className="reports-summary-note">—</p>
            ) : !hasGroupMonitoringData ? (
              <p className="reports-summary-note">
                No size monitoring group data is available yet.
              </p>
            ) : (
              <div className="reports-progress-list">
                <div className="reports-progress-heading">
                  <span>Normal Groups</span>
                  <strong>
                    {formatNumber(sizeMonitoringSummary.normalGroups)} /{' '}
                    {formatNumber(sizeMonitoringSummary.totalGroups)}
                  </strong>
                </div>
                <div className="reports-progress-track">
                  <div
                    className="reports-progress-fill passed"
                    style={{
                      width: `${
                        (sizeMonitoringSummary.normalGroups /
                          sizeMonitoringSummary.totalGroups) *
                        100
                      }%`,
                    }}
                  />
                </div>

                <div className="reports-progress-heading">
                  <span>Warning Groups</span>
                  <strong>
                    {formatNumber(sizeMonitoringSummary.warningGroups)} /{' '}
                    {formatNumber(sizeMonitoringSummary.totalGroups)}
                  </strong>
                </div>
                <div className="reports-progress-track">
                  <div
                    className="reports-progress-fill issues"
                    style={{
                      width: `${
                        (sizeMonitoringSummary.warningGroups /
                          sizeMonitoringSummary.totalGroups) *
                        100
                      }%`,
                    }}
                  />
                </div>

                <div className="reports-progress-heading">
                  <span>Insufficient Groups</span>
                  <strong>
                    {formatNumber(sizeMonitoringSummary.insufficientGroups)} /{' '}
                    {formatNumber(sizeMonitoringSummary.totalGroups)}
                  </strong>
                </div>
                <div className="reports-progress-track">
                  <div
                    className="reports-progress-fill insufficient"
                    style={{
                      width: `${
                        (sizeMonitoringSummary.insufficientGroups /
                          sizeMonitoringSummary.totalGroups) *
                        100
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Report History */}
      <section className="dashboard-panel reports-history-panel">
        <div className="panel-heading">
          <div>
            <h2>Report History</h2>
            <p>Available backup verification records from the database.</p>
          </div>

          <div className="reports-record-count">
            {loading || error
              ? '—'
              : `${formatNumber(filteredReports.length)} Reports`}
          </div>
        </div>

        {/* Search and Filters */}
        <div className="reports-toolbar">
          <div className="reports-search">
            <Search size={17} />

            <input
              type="search"
              aria-label="Search by Report ID, source, or date"
              placeholder="Search Report ID, source, or date..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(event) => setSourceFilter(event.target.value)}
          >
            <option value="All Sources">All Sources</option>

            {availableSources.map((source) => (
              <option key={source} value={source}>
                {source}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by overall scan status"
            value={scanStatusFilter}
            onChange={(event) => setScanStatusFilter(event.target.value)}
          >
            <option value="All Scan Statuses">All Scan Statuses</option>

            {scanStatusOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by source result"
            value={sourceResultFilter}
            onChange={(event) => setSourceResultFilter(event.target.value)}
          >
            <option value="All Source Results">All Source Results</option>

            {sourceResultOptions.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="reports-clear-button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>

          <button
            type="button"
            className="reports-clear-button"
            onClick={reloadReports}
            disabled={loading}
            aria-label="Refresh reports"
          >
            <RefreshCw size={15} />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="reports-empty">
            <RefreshCw size={24} className="spin" />
            <strong>Loading reports...</strong>
          </div>
        ) : error ? (
          <div className="reports-empty" role="alert">
            <AlertTriangle size={26} />
            <strong>Unable to load reports</strong>
            <p>{error}</p>

            <button
              type="button"
              className="reports-clear-button"
              onClick={reloadReports}
            >
              Try Again
            </button>
          </div>
        ) : (
          <>
            <div className="reports-print-header">
              <h1>BackupGuard Report</h1>

              <p>
                Generated:{' '}
                {new Intl.DateTimeFormat(locale, {
                  timeZone: 'Asia/Bangkok',
                  dateStyle: 'long',
                  timeStyle: 'short',
                }).format(new Date())}
              </p>
            </div>

            <div className="table-wrapper">
              <table className="backup-table reports-table">
                <thead>
                  <tr>
                    <th>REPORT ID</th>
                    <th>DATE</th>
                    <th>SOURCE</th>
                    <th>OVERALL SCAN</th>
                    <th>SOURCE RESULT</th>
                    <th>SOURCE STATUS</th>
                    <th>FILES DISCOVERED</th>
                    <th>SIZE MONITORING (GROUPS)</th>
                    <th>ACTION</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredReports.length > 0 ? (
                    filteredReports.map((report) => (
                      <tr key={report.scanResultId || report.id}>
                        <td className="reports-id">{report.id}</td>

                        <td>{formatReportDate(report.date, locale)}</td>

                        <td>{report.source}</td>

                        <td>
                          {report.overallStatus ? (
                            <span
                              className={`reports-result ${getStatusBadgeClass(
                                report.overallStatus,
                              )}`}
                            >
                              <span />
                              {report.overallStatus}
                            </span>
                          ) : (
                            t('No data')
                          )}
                        </td>

                        <td>
                          <span
                            className={`reports-result ${getStatusBadgeClass(
                              report.sourceResultStatus,
                            )}`}
                          >
                            <span />
                            {report.sourceResultStatus}
                          </span>
                        </td>

                        <td>
                          <span
                            className={`reports-result ${getStatusBadgeClass(
                              report.sourceStatus,
                            )}`}
                          >
                            <span />
                            {report.sourceStatus}
                          </span>
                        </td>

                        <td>
                          <strong>{formatNumber(report.totalFiles)}</strong>
                          {report.totalSizeBytes !== null && (
                            <div style={{ color: '#64748B', fontSize: 10 }}>
                              {formatBytes(report.totalSizeBytes)}
                            </div>
                          )}
                        </td>

                        <td>
                          {report.sizeMonitoring.hasData ? (
                            <div style={{ fontSize: 10, lineHeight: 1.5 }}>
                              <div>
                                {t('Normal')}:{' '}
                                <strong>
                                  {formatNumber(
                                    report.sizeMonitoring.normalGroups,
                                  )}
                                </strong>
                              </div>
                              <div>
                                {t('Warning')}:{' '}
                                <strong>
                                  {formatNumber(
                                    report.sizeMonitoring.warningGroups,
                                  )}
                                </strong>
                              </div>
                              <div>
                                {t('Insufficient')}:{' '}
                                <strong>
                                  {formatNumber(
                                    report.sizeMonitoring.insufficientGroups,
                                  )}
                                </strong>
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#64748B' }}>
                              {t('No monitoring data')}
                            </span>
                          )}
                        </td>

                        <td>
                          <button
                            type="button"
                            className="reports-view-button"
                            onClick={() => handleViewReport(report)}
                          >
                            <FileText size={14} />
                            View
                          </button>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="9">
                        <div className="reports-empty">
                          <FileText size={26} />
                          <strong>No reports found</strong>
                          <p>
                            No database records match this search and filter
                            combination.
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="reports-table-footer">
              <span>
                {`Showing ${formatNumber(filteredReports.length)} of ${formatNumber(total || reports.length)} database records`}
              </span>

              <span>Live database data</span>
            </div>
          </>
        )}
      </section>

      {/* Export Reports */}
      <section
        className="dashboard-panel reports-export-panel"
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(190px, 0.8fr) minmax(0, 2fr)',
          alignItems: 'center',
          columnGap: 28,
          rowGap: 20,
          padding: '24px',
        }}
      >
        <div className="reports-export-heading" style={{ minWidth: 0 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#1e293b' }}>
            Export Reports
          </h2>
          <p style={{ margin: '7px 0 0', color: '#8793a3', fontSize: 13, lineHeight: 1.5 }}>
            Export the currently filtered database report records.
          </p>
        </div>

        <div
          className="reports-export-content"
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto',
            alignItems: 'center',
            gap: 16,
            minWidth: 0,
          }}
        >
          <div
            className="reports-date-controls"
            style={{
              display: 'flex',
              alignItems: 'end',
              gap: 12,
              minWidth: 0,
              flexWrap: 'wrap',
            }}
          >
            <label style={{ display: 'grid', gap: 6, flex: '1 1 150px', minWidth: 135 }}>
              <span style={{
                color: '#64748b',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.045em',
                textTransform: 'uppercase',
              }}>From date</span>
              <input
                type="date"
                value={exportDateFrom}
                max={exportDateTo || undefined}
                onChange={(event) => setExportDateFrom(event.target.value)}
                style={{
                  boxSizing: 'border-box',
                  width: '100%',
                  height: 42,
                  padding: '0 10px',
                  border: '1px solid #dce4ee',
                  borderRadius: 9,
                  background: '#fff',
                  color: '#334155',
                  fontSize: 13,
                  fontWeight: 500,
                  fontFamily: 'inherit',
                }}
              />
            </label>

            <label style={{ display: 'grid', gap: 6, flex: '1 1 150px', minWidth: 135 }}>
              <span style={{
                color: '#64748b',
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.045em',
                textTransform: 'uppercase',
              }}>To date</span>
              <input
                type="date"
                value={exportDateTo}
                min={exportDateFrom || undefined}
                onChange={(event) => setExportDateTo(event.target.value)}
                style={{
                  boxSizing: 'border-box',
                  width: '100%',
                  height: 42,
                  padding: '0 10px',
                  border: '1px solid #dce4ee',
                  borderRadius: 9,
                  background: '#fff',
                  color: '#334155',
                  fontSize: 13,
                  fontWeight: 500,
                  fontFamily: 'inherit',
                }}
              />
            </label>

            <button
              type="button"
              className="reports-clear-button"
              onClick={() => { setExportDateFrom(''); setExportDateTo('') }}
              style={{
                height: 42,
                padding: '0 14px',
                border: '1px solid #dce5f0',
                borderRadius: 9,
                background: '#f8fafc',
                color: '#3567a8',
                fontSize: 12,
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              All available dates
            </button>
          </div>

          <div
            className="reports-export-actions"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <span
              className="reports-record-count"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 38,
                padding: '0 12px',
                border: '1px solid #e2e8f0',
                borderRadius: 9,
                background: '#f1f5f9',
                color: '#52647a',
                fontSize: 12,
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              {exportReports.length} records · {checklistDays.length} dates
            </span>

            <button
              type="button"
              className="reports-export-button"
              onClick={previewReport}
              disabled={loading || !!error || exportReports.length === 0}
            >
              <FileText size={17} />
              View Report
            </button>

            <button
              type="button"
              className="reports-export-button excel"
              onClick={exportExcel}
              disabled={loading || !!error || exportReports.length === 0}
            >
              <FileSpreadsheet size={17} />
              Export Excel (.xls)
              <Download size={15} />
            </button>

            <button
              type="button"
              className="reports-export-button pdf"
              onClick={exportPDF}
              disabled={loading || !!error || exportReports.length === 0}
            >
              <Printer size={17} />
              Export PDF
            </button>
          </div>
        </div>

        {exportFeedback && (
          <p
            className={`reports-export-feedback ${exportFeedback.type}`}
            role={exportFeedback.type === 'error' ? 'alert' : 'status'}
            style={{ gridColumn: '1 / -1', margin: 0 }}
          >
            {exportFeedback.message}
          </p>
        )}

        <style>{`
          @media (max-width: 1100px) {
            .reports-export-panel {
              grid-template-columns: 1fr !important;
            }
            .reports-export-content {
              grid-template-columns: 1fr !important;
            }
            .reports-export-actions {
              justify-content: flex-start !important;
            }
          }
          @media (max-width: 640px) {
            .reports-date-controls {
              align-items: stretch !important;
            }
            .reports-date-controls label {
              flex-basis: 100% !important;
            }
            .reports-export-actions {
              width: 100%;
            }
            .reports-export-actions .reports-export-button {
              flex: 1 1 auto;
            }
          }
        `}</style>
      </section>

      {/* Report Details Modal */}
      {selectedReport && (
        <div
          className="reports-modal-overlay"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedReport(null)
            }
          }}
        >
          <section
            className="reports-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-details-title"
          >
            <div className="reports-modal-heading">
              <div>
                <h2 id="report-details-title">Report Details</h2>
                <p>{selectedReport.id}</p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                aria-label="Close report details"
              >
                <X size={20} />
              </button>
            </div>

            {/* Report Information */}
            <div className="reports-detail-list">
              <div>
                <span>Report ID</span>
                <strong>{selectedReport.id}</strong>
              </div>

              <div>
                <span>Checked Date</span>
                <strong>
                  {formatReportDate(selectedReport.date, locale)}
                </strong>
              </div>

              <div>
                <span>Source</span>
                <strong>{selectedReport.source}</strong>
              </div>

              <div>
                <span>Overall Scan Status</span>
                <strong>{selectedReport.overallStatus || t('No data')}</strong>
              </div>

              <div>
                <span>Source Result</span>
                <strong>{selectedReport.sourceResultStatus}</strong>
              </div>

              <div>
                <span>Source Status</span>
                <strong>{selectedReport.sourceStatus}</strong>
              </div>

              <div>
                <span>Files Discovered</span>
                <strong>{formatNumber(selectedReport.totalFiles)}</strong>
              </div>

              <div>
                <span>Total Size</span>
                <strong>
                  {selectedReport.totalSizeBytes !== null
                    ? formatBytes(selectedReport.totalSizeBytes)
                    : t('No data')}
                </strong>
              </div>

              <div>
                <span>Duration</span>
                <strong>
                  {selectedReport.durationSeconds !== null
                    ? `${formatNumber(selectedReport.durationSeconds)} ${t('seconds')}`
                    : t('No data')}
                </strong>
              </div>

              <div>
                <span>Checked Groups</span>
                <strong>
                  {selectedReport.sizeMonitoring.hasData
                    ? formatNumber(selectedReport.sizeMonitoring.totalGroups)
                    : t('No data')}
                </strong>
              </div>

              {selectedReport.sizeMonitoring.hasData && (
                <>
                  <div>
                    <span>Normal Groups</span>
                    <strong className="reports-passed">
                      {formatNumber(selectedReport.sizeMonitoring.normalGroups)}
                    </strong>
                  </div>

                  <div>
                    <span>Warning Groups</span>
                    <strong className="reports-issues">
                      {formatNumber(
                        selectedReport.sizeMonitoring.warningGroups,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Insufficient Groups</span>
                    <strong>
                      {formatNumber(
                        selectedReport.sizeMonitoring.insufficientGroups,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Size Alerts</span>
                    <strong>
                      {selectedReport.sizeMonitoring.alertCount !== null
                        ? formatNumber(selectedReport.sizeMonitoring.alertCount)
                        : t('No data')}
                    </strong>
                  </div>
                </>
              )}
            </div>

            {!selectedReport.sizeMonitoring.hasData && (
              <p className="reports-summary-note">
                No size monitoring check data is available for this scan result.
              </p>
            )}

            {/* Scanned Files */}
            <div className="reports-issue-list">
              <h3>Scanned Files</h3>

              {detailLoading ? (
                <p className="reports-no-details">Loading file details...</p>
              ) : detailError ? (
                <div className="reports-error-message" role="alert">
                  <strong>Unable to load report details</strong>
                  <p>{detailError}</p>
                </div>
              ) : detailFiles.length > 0 ? (
                detailFiles.map((file) => (
                  <div
                    className="reports-issue-item"
                    key={file.id || file.fileName}
                  >
                    <strong>{file.fileName || 'Unnamed file'}</strong>

                    <p>
                      {formatBytes(file.sizeBytes)}
                      {file.modifiedAt
                        ? ` · ${t('Modified')} ${formatReportDate(file.modifiedAt, locale)}`
                        : ''}
                    </p>
                  </div>
                ))
              ) : (
                <p className="reports-no-details">
                  No file details are available for this scan record.
                </p>
              )}
            </div>

            {/* Scan Message */}
            {selectedReport.errorMessage && (
              <div className="reports-error-message">
                <strong>Scan Message</strong>
                <p>{selectedReport.errorMessage}</p>
              </div>
            )}

            <button
              type="button"
              className="reports-close-button"
              onClick={() => setSelectedReport(null)}
            >
              Close
            </button>
          </section>
        </div>
      )}

      {/* Backend Information */}
      <div className="reports-note">
        <Clock size={18} />

        <div>
          <strong>Report data from BackupGuard database</strong>

          <p>
            Scan and monitoring counts are reported separately. Discovering
            files during a scan does not verify file contents, and size checks
            are evaluated per backup group rather than per file.
          </p>
        </div>
      </div>
    </div>,
  )
}

export default Reports
