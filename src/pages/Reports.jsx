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
} from 'lucide-react'

const sourceOptions = [
  'INET Server',
  'HQ Server 1',
  'HQ Server 2',
  'Cloud Backup',
]
const resultOptions = ['Success', 'Warning', 'Failed', 'Running']

const sampleReports = [
  {
    id: 'RPT-20261201-001',
    name: 'Daily Backup Verification',
    date: '2026-12-01T23:30:15+07:00',
    source: 'INET Server',
    total: 25,
    passed: 25,
    warningFiles: 0,
    failedFiles: 0,
    status: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'RPT-20261201-002',
    name: 'Daily Backup Verification',
    date: '2026-12-01T23:35:20+07:00',
    source: 'HQ Server 1',
    total: 18,
    passed: 16,
    warningFiles: 2,
    failedFiles: 0,
    status: 'Warning',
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
    id: 'RPT-20261201-003',
    name: 'Daily Backup Verification',
    date: '2026-12-01T23:40:10+07:00',
    source: 'HQ Server 2',
    total: 20,
    passed: 20,
    warningFiles: 0,
    failedFiles: 0,
    status: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'RPT-20261201-004',
    name: 'Daily Backup Verification',
    date: '2026-12-01T23:50:45+07:00',
    source: 'Cloud Backup',
    total: 15,
    passed: 13,
    warningFiles: 2,
    failedFiles: 0,
    status: 'Warning',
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
    id: 'RPT-20261130-001',
    name: 'Daily Backup Verification',
    date: '2026-11-30T23:30:15+07:00',
    source: 'INET Server',
    total: 24,
    passed: 24,
    warningFiles: 0,
    failedFiles: 0,
    status: 'Success',
    fileIssues: [],
    errorMessage: '',
  },
  {
    id: 'RPT-20261130-002',
    name: 'Daily Backup Verification',
    date: '2026-11-30T22:10:00+07:00',
    source: 'HQ Server 1',
    total: 5,
    passed: 2,
    warningFiles: 0,
    failedFiles: 3,
    status: 'Failed',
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
    id: 'RPT-20261202-001',
    name: 'Daily Backup Verification',
    date: '2026-12-02T13:40:00+07:00',
    source: 'Cloud Backup',
    total: 8,
    passed: 3,
    warningFiles: 0,
    failedFiles: 0,
    status: 'Running',
    fileIssues: [],
    errorMessage: '',
  },
]

function formatReportDate(value) {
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
    hour12: false,
  }).format(date)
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

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (character) => {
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

  return `<Cell${styleAttribute}><Data ss:Type="${type}">${escapeXml(value)}</Data></Cell>`
}

function Reports() {
  const [search, setSearch] = useState('')
  const [sourceFilter, setSourceFilter] = useState('All Sources')
  const [resultFilter, setResultFilter] = useState('All Results')
  const [selectedReport, setSelectedReport] = useState(null)
  const [exportFeedback, setExportFeedback] = useState(null)
  const normalizedSearch = search.trim().toLowerCase()

  const filteredReports = useMemo(() => {
    return sampleReports.filter((report) => {
      const matchesSearch =
        !normalizedSearch ||
        report.id.toLowerCase().includes(normalizedSearch) ||
        report.name.toLowerCase().includes(normalizedSearch) ||
        report.source.toLowerCase().includes(normalizedSearch) ||
        getSearchableDate(report.date).includes(normalizedSearch)

      const matchesSource =
        sourceFilter === 'All Sources' || report.source === sourceFilter
      const matchesResult =
        resultFilter === 'All Results' || report.status === resultFilter

      return matchesSearch && matchesSource && matchesResult
    })
  }, [normalizedSearch, sourceFilter, resultFilter])

  useEffect(() => {
    if (!selectedReport) {
      return undefined
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setSelectedReport(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [selectedReport])

  const completedReports = sampleReports.filter(
    (report) => report.status !== 'Running'
  )
  const totalFiles = completedReports.reduce(
    (sum, report) => sum + report.total,
    0
  )
  const totalPassed = completedReports.reduce(
    (sum, report) => sum + report.passed,
    0
  )
  const totalIssues = completedReports.reduce(
    (sum, report) => sum + report.warningFiles + report.failedFiles,
    0
  )

  function clearFilters() {
    setSearch('')
    setSourceFilter('All Sources')
    setResultFilter('All Results')
  }

  function exportExcel() {
    let downloadUrl = ''
    let link

    try {
      const headers = [
        'Report ID',
        'Report Name',
        'Checked Date and Time',
        'Source',
        'Total Files',
        'Successful Files',
        'Warning Files',
        'Failed Files',
        'Result',
        'File Issue Details',
        'Error Message',
      ]
      const rows = filteredReports.map((report) => [
        report.id,
        report.name,
        formatReportDate(report.date),
        report.source,
        report.total,
        report.passed,
        report.warningFiles,
        report.failedFiles,
        report.status,
        report.fileIssues
          .map((issue) => `${issue.fileName}: ${issue.message}`)
          .join('; '),
        report.errorMessage,
      ])
      const notice = 'SAMPLE DATA ONLY — NOT VERIFIED BACKEND RESULTS'
      const spreadsheetRows = [
        `<Row><Cell ss:StyleID="Notice" ss:MergeAcross="${headers.length - 1}"><Data ss:Type="String">${escapeXml(notice)}</Data></Cell></Row>`,
        `<Row>${headers.map((header) => createExcelCell(header, 'String', 'Header')).join('')}</Row>`,
        ...rows.map((row) =>
          `<Row>${row
            .map((value) =>
              createExcelCell(
                value,
                typeof value === 'number' ? 'Number' : 'String'
              )
            )
            .join('')}</Row>`
        ),
      ].join('')
      const spreadsheet = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<?mso-application progid="Excel.Sheet"?>',
        '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">',
        '<Styles>',
        '<Style ss:ID="Header"><Font ss:Bold="1"/><Interior ss:Color="#D9E7FF" ss:Pattern="Solid"/></Style>',
        '<Style ss:ID="Notice"><Font ss:Bold="1" ss:Color="#9A6700"/><Interior ss:Color="#FFF2CC" ss:Pattern="Solid"/></Style>',
        '</Styles>',
        '<Worksheet ss:Name="Reports"><Table>',
        spreadsheetRows,
        '</Table></Worksheet></Workbook>',
      ].join('')
      const blob = new Blob(['\uFEFF', spreadsheet], {
        type: 'application/vnd.ms-excel;charset=utf-8',
      })

      downloadUrl = URL.createObjectURL(blob)
      link = document.createElement('a')
      link.href = downloadUrl
      link.download = 'BackupGuard_Report.xls'
      document.body.appendChild(link)
      link.click()
      setExportFeedback({
        type: 'success',
        message:
          'Excel export file is ready; save it from your browser download prompt. It contains Sample Data, not verified Backend results.',
      })
    } catch (error) {
      console.error('Unable to export Excel report.', error)
      setExportFeedback({
        type: 'error',
        message: 'Excel export failed. Please try again.',
      })
    } finally {
      if (link) {
        link.remove()
      }
      if (downloadUrl) {
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
    }
  }

  function exportPDF() {
    try {
      setExportFeedback(null)
      window.print()
      setExportFeedback({
        type: 'info',
        message:
          'Print dialog requested. Choose Save as PDF to create the filtered Sample Data report.',
      })
    } catch (error) {
      console.error('Unable to open the PDF print dialog.', error)
      setExportFeedback({
        type: 'error',
        message: 'PDF export could not be started. Please try again.',
      })
    }
  }

  return (
    <div className="dashboard-content reports-page">
      <div className="page-heading">
        <div>
          <h1>Reports</h1>
          <p>
            Review backup verification results and generate reports.
          </p>
        </div>

        <div className="reports-date-label">
          <CalendarDays size={16} />
          <span>Report Center</span>
        </div>
      </div>

      <section className="reports-stats">
        <div className="reports-stat-card">
          <div className="reports-stat-icon blue">
            <FileText size={21} />
          </div>
          <div>
            <span>Total Reports</span>
            <strong>{sampleReports.length}</strong>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon purple">
            <Files size={21} />
          </div>
          <div>
            <span>Files Reviewed</span>
            <strong>{totalFiles}</strong>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon green">
            <CheckCircle2 size={21} />
          </div>
          <div>
            <span>Files Passed</span>
            <strong>{totalPassed}</strong>
          </div>
        </div>

        <div className="reports-stat-card">
          <div className="reports-stat-icon orange">
            <AlertTriangle size={21} />
          </div>
          <div>
            <span>Issues Found</span>
            <strong>{totalIssues}</strong>
          </div>
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading">
          <div>
            <h2>Backup Verification Summary</h2>
            <p>Summary of the sample backup verification records.</p>
          </div>
        </div>

        <div className="reports-progress-list">
          <div className="reports-progress-heading">
            <span>Passed Files</span>
            <strong>{totalPassed} / {totalFiles}</strong>
          </div>
          <div className="reports-progress-track">
            <div
              className="reports-progress-fill passed"
              style={{
                width: `${totalFiles ? (totalPassed / totalFiles) * 100 : 0}%`,
              }}
            />
          </div>

          <div className="reports-progress-heading">
            <span>Files with Issues</span>
            <strong>{totalIssues} / {totalFiles}</strong>
          </div>
          <div className="reports-progress-track">
            <div
              className="reports-progress-fill issues"
              style={{
                width: `${totalFiles ? (totalIssues / totalFiles) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      </section>

      <section className="dashboard-panel reports-history-panel">
        <div className="panel-heading">
          <div>
            <h2>Report History</h2>
            <p>Available backup verification reports.</p>
          </div>

          <span className="reports-record-count">
            {filteredReports.length} Reports
          </span>
        </div>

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
            <option>All Sources</option>
            {sourceOptions.map((source) => (
              <option key={source}>{source}</option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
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
            className="reports-clear-button"
            onClick={clearFilters}
          >
            Clear Filters
          </button>
        </div>

        <div className="reports-print-header">
          <h1>รายงาน BackupGuard / BackupGuard Report</h1>
          <p>
            วันที่จัดทำ / Generated:{' '}
            {new Intl.DateTimeFormat('th-TH', {
              dateStyle: 'long',
              timeStyle: 'short',
            }).format(new Date())}
          </p>
          <p className="reports-print-disclaimer">
            ข้อมูลตัวอย่างเท่านั้น ไม่ใช่ผลตรวจจริง / Sample data only — not
            verified scan results
          </p>
        </div>

        <div className="table-wrapper">
          <table className="backup-table reports-table">
            <thead>
              <tr>
                <th>REPORT ID</th>
                <th>REPORT NAME</th>
                <th>DATE</th>
                <th>SOURCE</th>
                <th>TOTAL FILES</th>
                <th>FILES PASSED</th>
                <th>PROBLEM FILES</th>
                <th>RESULT</th>
                <th>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {filteredReports.length > 0 ? (
                filteredReports.map((report) => (
                  <tr key={report.id}>
                    <td className="reports-id">{report.id}</td>
                    <td>{report.name}</td>
                    <td>{formatReportDate(report.date)}</td>
                    <td>{report.source}</td>
                    <td>{report.total}</td>
                    <td>{report.passed}</td>
                    <td>{report.warningFiles + report.failedFiles}</td>
                    <td>
                      <span className={`reports-result ${report.status.toLowerCase()}`}>
                        <span />
                        {report.status}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="reports-view-button"
                        onClick={() => setSelectedReport(report)}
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
                        No sample reports match this search and filter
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
            Showing {filteredReports.length} of {sampleReports.length} sample
            reports
          </span>
          <span>Sample data only — not real scan results</span>
        </div>
      </section>

      <section className="dashboard-panel reports-export-panel">
        <div>
          <h2>Export Reports</h2>
          <p>Export the currently filtered sample report records.</p>
        </div>

        <div className="reports-export-actions">
          <button
            type="button"
            className="reports-export-button excel"
            onClick={exportExcel}
          >
            <FileSpreadsheet size={17} />
            Export Excel (.xls)
            <Download size={15} />
          </button>

          <button
            type="button"
            className="reports-export-button pdf"
            onClick={exportPDF}
          >
            <Printer size={17} />
            Export PDF
          </button>
        </div>

        {exportFeedback && (
          <p
            className={`reports-export-feedback ${exportFeedback.type}`}
            role={exportFeedback.type === 'error' ? 'alert' : 'status'}
          >
            {exportFeedback.message}
          </p>
        )}
      </section>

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

            <div className="reports-detail-list">
              <div>
                <span>Report ID</span>
                <strong>{selectedReport.id}</strong>
              </div>
              <div>
                <span>Report Name</span>
                <strong>{selectedReport.name}</strong>
              </div>
              <div>
                <span>Checked Date</span>
                <strong>{formatReportDate(selectedReport.date)}</strong>
              </div>
              <div>
                <span>Source</span>
                <strong>{selectedReport.source}</strong>
              </div>
              <div>
                <span>Result</span>
                <strong>{selectedReport.status}</strong>
              </div>
              <div>
                <span>Total Files</span>
                <strong>{selectedReport.total}</strong>
              </div>
              <div>
                <span>Files Passed</span>
                <strong className="reports-passed">
                  {selectedReport.passed}
                </strong>
              </div>
              <div>
                <span>Files with Issues</span>
                <strong className="reports-issues">
                  {selectedReport.warningFiles + selectedReport.failedFiles}
                </strong>
              </div>
            </div>

            {selectedReport.fileIssues.length > 0 ? (
              <div className="reports-issue-list">
                <h3>Issue Details</h3>
                {selectedReport.fileIssues.map((issue, index) => (
                  <div
                    className="reports-issue-item"
                    key={`${issue.fileName}-${index}`}
                  >
                    <strong>{issue.fileName}</strong>
                    <span className={`reports-result ${issue.status.toLowerCase()}`}>
                      <span />
                      {issue.status}
                    </span>
                    <p>{issue.message}</p>
                  </div>
                ))}
              </div>
            ) : selectedReport.errorMessage ? null : (
              <p className="reports-no-details">
                No additional report details are available for this record.
              </p>
            )}

            {selectedReport.errorMessage && (
              <div className="reports-error-message">
                <strong>Error Message</strong>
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

      <div className="reports-note">
        <AlertTriangle size={18} />
        <div>
          <strong>Backend Reports API Not Available — Sample Data</strong>
          <p>
            The Backend currently provides backup-source status only; it has
            no Reports API. These records are sample UI data, not verified
            scan results. Excel and PDF exports retain the sample-data label.
          </p>
        </div>
      </div>
    </div>
  )
}

export default Reports
