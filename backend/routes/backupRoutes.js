
const express = require('express')
const path = require('path')
const router = express.Router()

const {
  scanAllBackupFiles
} = require('../services/backupScanner')

const {
  getOneDriveBackupFiles
} = require('../services/oneDriveService')

const pool = require('../config/database')

const { sendScanNotification } = require('../services/teamsNotification')

async function notifyTeamsWithoutBlocking(payload) {
  try {
    const result = await sendScanNotification(payload)
    if (result?.skipped) {
      console.log('[Teams Notification] Skipped:', result.reason)
    } else {
      console.log('[Teams Notification] Sent successfully.')
    }
  } catch (error) {
    // Teams delivery must never change the result of a completed backup scan.
    console.error('[Teams Notification] Delivery failed:', error.message)
  }
}


// PostgreSQL query adapter. Existing handlers expect mysql2's [rows] shape;
// this helper keeps that response shape while translating ? placeholders.
function toPostgresPlaceholders(sql) {
  let index = 0
  return sql.replace(/\?/g, () => `$${++index}`)
}

async function executeRows(sql, params = []) {
  const result = await pool.query(toPostgresPlaceholders(sql), params)
  return [result.rows]
}

const {
  buildGroupKey,
  buildLegacyGroupKey,
  isMoreRecentFile,
  recordScanSizeChecks
} = require('../services/backupSizeMonitoring')

function getMonitoringPagination(query) {
  const limit = query.limit === undefined ? 500 : Number(query.limit)
  const offset = query.offset === undefined ? 0 : Number(query.offset)

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 500 ||
    !Number.isSafeInteger(offset) ||
    offset < 0
  ) {
    return null
  }

  return { limit, offset }
}

function getMonitoringFilters(query) {
  const scanId = query.scanId === undefined
    ? 'all'
    : String(query.scanId)
  const date = query.date === undefined ? '' : String(query.date)
  const sourceCode = query.sourceCode === undefined
    ? ''
    : String(query.sourceCode)
  const search = query.search === undefined ? '' : String(query.search).trim()
  const numericScanId = Number(scanId)

  if (
    (
      scanId !== 'all' &&
      scanId !== 'latest' &&
      (!/^[1-9]\d*$/.test(scanId) || !Number.isSafeInteger(numericScanId))
    ) ||
    (
      date &&
      (
        !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        Number.isNaN(new Date(`${date}T00:00:00.000Z`).getTime()) ||
        new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10) !== date
      )
    ) ||
    sourceCode.length > 100 ||
    search.length > 120
  ) {
    return null
  }

  return { scanId, date, sourceCode, search }
}

function getMonitoringWhere(filters, latestScanId) {
  const conditions = []
  const params = []

  if (filters.scanId === 'latest') {
    if (latestScanId === null) {
      conditions.push('1 = 0')
    } else {
      conditions.push('scans.id = ?')
      params.push(latestScanId)
    }
  } else if (filters.scanId !== 'all') {
    conditions.push('scans.id = ?')
    params.push(Number(filters.scanId))
  }

  if (filters.date) {
    conditions.push('DATE(scans.started_at) = ?')
    params.push(filters.date)
  }

  if (filters.sourceCode && filters.sourceCode !== 'All Sources') {
    conditions.push('sources.source_code = ?')
    params.push(filters.sourceCode)
  }

  if (filters.search) {
    conditions.push(`(
      POSITION(? IN LOWER(checks.group_key)) > 0
      OR POSITION(? IN LOWER(sources.source_name)) > 0
      OR EXISTS (
        SELECT 1
        FROM backup_files search_files
        WHERE search_files.scan_result_id = checks.scan_result_id
          AND POSITION(? IN LOWER(search_files.file_name)) > 0
      )
    )`)
    const searchTerm = filters.search.toLowerCase()
    params.push(searchTerm, searchTerm, searchTerm)
  }

  return {
    clause: conditions.length
      ? `WHERE ${conditions.join(' AND ')}`
      : '',
    params
  }
}

function getMonitoringGroupKey(scanResultId, sourceId, groupKey) {
  return `${String(scanResultId)}\u0000${String(sourceId)}\u0000${groupKey}`
}

async function addLastModifiedAtToChecks(checks) {
  const scanResultIds = [...new Set(
    checks.map((check) => check.scanResultId)
  )]

  if (!scanResultIds.length) {
    return checks.map((check) => ({
      ...check,
      displayName: null,
      lastModifiedAt: null
    }))
  }

  const placeholders = scanResultIds.map(() => '?').join(', ')

  const [fileRows] = await executeRows(`
    SELECT
      bf.scan_result_id AS "scanResultId",
      results.source_id AS "sourceId",
      bf.id AS "fileId",
      bf.file_name AS "fileName",
      bf.file_path AS "filePath",
      bf.modified_at AS "lastModifiedAt"
    FROM backup_files bf
    INNER JOIN backup_scan_results results
      ON results.id = bf.scan_result_id
    WHERE bf.scan_result_id IN (${placeholders})
    ORDER BY bf.scan_result_id, results.source_id, bf.id
  `, scanResultIds)

  const latestModifiedByGroup = new Map()

  for (const file of fileRows) {
    if (
      file.fileName === null ||
      file.fileName === undefined ||
      file.filePath === null ||
      file.filePath === undefined
    ) {
      continue
    }

    const candidate = {
      ...file,
      modifiedAt: file.lastModifiedAt
    }
    const groupKeys = new Set([
      buildGroupKey(file.filePath, file.fileName),
      buildLegacyGroupKey(file.filePath, file.fileName)
    ])

    for (const groupKey of groupKeys) {
      const checkKey = getMonitoringGroupKey(
        file.scanResultId,
        file.sourceId,
        groupKey
      )
      const currentLatest = latestModifiedByGroup.get(checkKey)

      if (isMoreRecentFile(candidate, currentLatest)) {
        latestModifiedByGroup.set(checkKey, candidate)
      }
    }
  }

  return checks.map((check) => {
    const latestModified = latestModifiedByGroup.get(
      getMonitoringGroupKey(
        check.scanResultId,
        check.sourceId,
        check.groupKey
      )
    )

    return {
      ...check,
      displayName: latestModified ? latestModified.fileName : null,
      lastModifiedAt: latestModified
        ? latestModified.lastModifiedAt
        : null
    }
  })
}

async function addDisplayNamesToAlerts(alerts) {
  if (!alerts.length) {
    return alerts.map((alert) => ({ ...alert, displayName: null }))
  }

  const scanSourcePairs = new Map()

  for (const alert of alerts) {
    const pairKey = `${String(alert.scanId)}\u0000${String(alert.sourceId)}`
    scanSourcePairs.set(pairKey, {
      scanId: alert.scanId,
      sourceId: alert.sourceId
    })
  }

  const pairs = [...scanSourcePairs.values()]
  const pairConditions = pairs
    .map(() => '(results.scan_id = ? AND results.source_id = ?)')
    .join(' OR ')
  const params = pairs.flatMap(({ scanId, sourceId }) => [
    scanId,
    sourceId
  ])
  const [fileRows] = await executeRows(`
    SELECT
      results.scan_id AS "scanId",
      results.source_id AS "sourceId",
      bf.id AS "fileId",
      bf.file_name AS "fileName",
      bf.file_path AS "filePath",
      bf.modified_at AS "modifiedAt"
    FROM backup_scan_results results
    INNER JOIN backup_files bf
      ON bf.scan_result_id = results.id
    WHERE ${pairConditions}
    ORDER BY results.scan_id, results.source_id, bf.id
  `, params)
  const latestFileByGroup = new Map()

  for (const file of fileRows) {
    if (
      file.fileName === null ||
      file.fileName === undefined ||
      file.filePath === null ||
      file.filePath === undefined
    ) {
      continue
    }

    const groupKeys = new Set([
      buildGroupKey(file.filePath, file.fileName),
      buildLegacyGroupKey(file.filePath, file.fileName)
    ])

    for (const groupKey of groupKeys) {
      const groupKeyForAlert = getMonitoringGroupKey(
        file.scanId,
        file.sourceId,
        groupKey
      )
      const currentLatest = latestFileByGroup.get(groupKeyForAlert)

      if (isMoreRecentFile(file, currentLatest)) {
        latestFileByGroup.set(groupKeyForAlert, file)
      }
    }
  }

  return alerts.map((alert) => {
    const latestFile = latestFileByGroup.get(
      getMonitoringGroupKey(alert.scanId, alert.sourceId, alert.groupKey)
    )

    return {
      ...alert,
      displayName: latestFile ? latestFile.fileName : null
    }
  })
}

async function getBackupSizeAlerts(pagination) {
  const [countRows] = await executeRows(
    'SELECT COUNT(*) AS total FROM backup_size_alerts'
  )

  const [rows] = await executeRows(`
    SELECT
      alerts.id,
      alerts.scan_id AS "scanId",
      alerts.source_id AS "sourceId",
      sources.source_code AS "sourceCode",
      sources.source_name AS "sourceName",
      alerts.group_key AS "groupKey",
      alerts.current_size_bytes AS "currentSizeBytes",
      alerts.previous_day_size_bytes AS "previousSizeBytes",
      alerts.average_7d_size_bytes AS "average7dSizeBytes",
      alerts.change_previous_percent AS "changeVsPreviousPct",
      alerts.change_average_percent AS "changeVsAvg7Pct",
      alerts.alert_reason AS "alertReason",
      alerts.created_at AS "createdAt",
      scans.started_at AS "scannedAt"
    FROM backup_size_alerts alerts
    INNER JOIN backup_scans scans
      ON scans.id = alerts.scan_id
    INNER JOIN backup_sources sources
      ON sources.id = alerts.source_id
    ORDER BY alerts.created_at DESC, alerts.id DESC
    LIMIT ? OFFSET ?
  `, [pagination.limit, pagination.offset])

  return {
    total: Number(countRows[0].total || 0),
    data: rows
  }
}

// ==========================================
// รายชื่อแหล่ง Backup
// ==========================================

async function getLatestScanData(sourceId, includeFiles = true) {
  const [scanRows] = await executeRows(`
    SELECT id, started_at AS "checkedAt"
    FROM backup_scans
    WHERE completed_at IS NOT NULL
    ORDER BY started_at DESC, id DESC
    LIMIT 1
  `)
  const latestScan = scanRows[0] || null
  const [sourceRows] = await executeRows(`
    SELECT
      bs.source_code AS "sourceId",
      bs.source_name AS "sourceName",
      bs.location,
      sr.id AS "scanResultId",
      sr.scan_status AS "scanStatus",
      sr.error_message AS "errorMessage",
      COUNT(bf.id) AS "storedFileCount",
      COALESCE(SUM(bf.size_bytes), 0) AS "storedSizeBytes",
      MAX(bf.modified_at) AS "latestBackup"
    FROM backup_sources bs
    LEFT JOIN backup_scan_results sr
      ON sr.source_id = bs.id AND sr.scan_id = ?
    LEFT JOIN backup_files bf
      ON bf.scan_result_id = sr.id
    WHERE 1 = 1
    GROUP BY
      bs.id,
      bs.source_code,
      bs.source_name,
      bs.location,
      sr.id,
      sr.scan_status,
      sr.error_message
    ORDER BY bs.id
  `, [latestScan?.id ?? null])

  const sources = sourceRows.map((row) => {
    const fileCount = Number(row.storedFileCount || 0)
    const totalSizeBytes = Number(row.storedSizeBytes || 0)
    let status = 'UNAVAILABLE'

    if (row.scanStatus === 'Success') {
      status = fileCount > 0 ? 'FOUND' : 'EMPTY'
    } else if (row.errorMessage === 'Backup source is not configured') {
      status = 'NOT_CONFIGURED'
    }

    return {
      sourceId: row.sourceId,
      sourceName: row.sourceName,
      location: row.location,
      status,
      fileCount,
      totalSizeBytes,
      totalSizeGB: totalSizeBytes / (1024 ** 3),
      latestBackup: row.latestBackup,
      ...(row.errorMessage ? { message: row.errorMessage } : {}),
      ...(!row.scanResultId && latestScan
        ? { message: 'No result was saved for this source in the latest scan.' }
        : {}),
      ...(!latestScan
        ? { message: 'No completed backup scan is available.' }
        : {})
    }
  })

  let files = []

  if (latestScan && includeFiles) {
    const params = [latestScan.id]
    const sourceFilter = sourceId ? ' AND bs.source_code = ?' : ''

    if (sourceId) {
      params.push(sourceId)
    }

    const [fileRows] = await executeRows(`
      SELECT
        bf.file_name AS "fileName",
        bf.size_bytes AS "sizeBytes",
        bf.modified_at AS "modifiedAt",
        bs.source_code AS "sourceId",
        bs.source_name AS "sourceName"
      FROM backup_files bf
      INNER JOIN backup_scan_results sr
        ON sr.id = bf.scan_result_id
      INNER JOIN backup_sources bs
        ON bs.id = sr.source_id
      WHERE sr.scan_id = ?
        ${sourceFilter}
      ORDER BY bs.id, bf.file_name
    `, params)

    files = fileRows.map((file) => ({
      fileName: file.fileName,
      extension: path.extname(file.fileName).toLowerCase(),
      sizeBytes: Number(file.sizeBytes || 0),
      sizeGB: Number(file.sizeBytes || 0) / (1024 ** 3),
      modifiedAt: file.modifiedAt
        ? new Date(file.modifiedAt).toISOString()
        : '',
      sourceId: file.sourceId,
      sourceName: file.sourceName
    }))
  }

  return {
    checkedAt: latestScan?.checkedAt || null,
    sources: sourceId
      ? sources.filter((source) => source.sourceId === sourceId)
      : sources,
    files
  }
}

// ==========================================
// GET: ตรวจสอบสถานะ Backup ทั้งหมด
// ==========================================

router.get('/status', async (req, res) => {
  try {
    const results = await getLatestScanData(undefined, false)
    const [successfulScanRows] = await executeRows(`
      SELECT completed_at AS "lastSuccessfulScanAt"
      FROM backup_scans
      WHERE scan_status = 'Success'
        AND completed_at IS NOT NULL
      ORDER BY completed_at DESC, id DESC
      LIMIT 1
    `)

    res.json({
      success: true,
      checkedAt: results.checkedAt,
      lastSuccessfulScanAt:
        successfulScanRows[0]?.lastSuccessfulScanAt ?? null,
      data: results.sources.map((source) => ({
        id: source.sourceId,
        name: source.sourceName,
        location: source.location,
        status: source.status,
        fileCount: source.fileCount,
        sizeGB: source.totalSizeGB,
        latestBackup: source.latestBackup,
        databaseCount: null,
        ...(source.message ? { message: source.message } : {})
      }))
    })
  } catch (error) {
    console.error('BACKUP STATUS ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve saved backup status',
      error: error.message
    })
  }
})

// ==========================================
// GET: อ่าน Backup Sources จาก MySQL
// ==========================================

router.get('/sources', async (req, res) => {
  try {
    const [sources] = await executeRows(`
      SELECT
        id,
        source_code AS "sourceId",
        source_name AS "sourceName",
        location,
        is_active AS "isActive"
        FROM backup_sources
        WHERE is_active = TRUE
        ORDER BY id
    `)

    res.json({
      success: true,
      total: sources.length,
      data: sources
    })
  } catch (error) {
    console.error('BACKUP SOURCES API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve Backup Sources',
      error: error.message
    })
  }
})

// ==========================================
// GET: แสดงรายการไฟล์ Backup
// ==========================================

router.get('/files', async (req, res) => {
  const { sourceId } = req.query

  if (
    sourceId !== undefined &&
    (typeof sourceId !== 'string' || !/^[A-Z0-9-]{1,80}$/.test(sourceId))
  ) {
    return res.status(400).json({
      success: false,
      message: 'sourceId must be a valid Backup Source ID'
    })
  }

  try {
    const results = await getLatestScanData(sourceId)
    const totalSizeBytes = results.files.reduce(
      (total, file) => total + file.sizeBytes,
      0
    )

    res.json({
      success: true,
      checkedAt: results.checkedAt,
      data: {
        fileCount: results.files.length,
        totalSizeBytes,
        totalSizeGB: totalSizeBytes / (1024 ** 3),
        files: results.files,
        sources: results.sources
      }
    })
  } catch (error) {
    console.error('BACKUP FILES ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve saved backup files',
      error: error.message
    })
  }
})

// ==========================================
// GET: Dynamic Dashboard summary (latest scan per active source)
// ==========================================
router.get('/dashboard-summary', async (req, res) => {
  try {
    const [rows] = await executeRows(`
      SELECT
        bs.id AS "sourceDbId",
        bs.source_code AS "sourceId",
        bs.source_name AS "sourceName",
        bs.location,
        bs.storage_type AS "storageType",
        bs.folder_path AS "folderPath",
        bs.is_active AS "isActive",
        latest.scan_id AS "scanId",
        latest.scan_status AS "scanStatus",
        latest.started_at AS "lastScanAt",
        latest.error_message AS "errorMessage",
        COALESCE(file_totals.file_count, 0) AS "fileCount",
        COALESCE(file_totals.total_size_bytes, 0) AS "totalSizeBytes"
      FROM backup_sources bs
      LEFT JOIN LATERAL (
        SELECT s.id AS scan_id, sr.scan_status, s.started_at, sr.error_message, sr.id AS scan_result_id
        FROM backup_scan_results sr
        INNER JOIN backup_scans s ON s.id = sr.scan_id
        WHERE sr.source_id = bs.id AND s.completed_at IS NOT NULL
        ORDER BY s.started_at DESC, s.id DESC, sr.id DESC
        LIMIT 1
      ) latest ON TRUE
      LEFT JOIN LATERAL (
        SELECT COUNT(*) AS file_count, COALESCE(SUM(bf.size_bytes), 0) AS total_size_bytes
        FROM backup_files bf
        WHERE bf.scan_result_id = latest.scan_result_id
      ) file_totals ON TRUE
      WHERE bs.is_active = TRUE
      ORDER BY bs.id ASC
    `)

    const sources = rows.map((row) => {
      const status = row.scanStatus === 'Success'
        ? (Number(row.fileCount) > 0 ? 'FOUND' : 'EMPTY')
        : row.scanStatus === 'Failed'
          ? 'UNAVAILABLE'
          : row.folderPath
            ? 'NOT_SCANNED'
            : 'NOT_CONFIGURED'
      return {
        sourceDbId: Number(row.sourceDbId),
        sourceId: row.sourceId,
        sourceName: row.sourceName,
        location: row.location || row.folderPath || '',
        storageType: row.storageType || 'UNKNOWN',
        folderPath: row.folderPath || '',
        isActive: row.isActive === true,
        scanId: row.scanId === null ? null : Number(row.scanId),
        status,
        scanStatus: row.scanStatus || null,
        lastScanAt: row.lastScanAt || null,
        message: row.errorMessage || '',
        fileCount: Number(row.fileCount || 0),
        totalSizeBytes: Number(row.totalSizeBytes || 0),
        totalSizeGB: Number(row.totalSizeBytes || 0) / (1024 ** 3),
      }
    })
    const successfulSources = sources.filter((source) => source.scanStatus === 'Success')
    const totalFiles = successfulSources.reduce((sum, source) => sum + source.fileCount, 0)
    const totalSizeBytes = successfulSources.reduce((sum, source) => sum + source.totalSizeBytes, 0)

    return res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      data: {
        sourceCount: sources.length,
        configuredCount: sources.filter((source) => Boolean(source.folderPath)).length,
        notConfiguredCount: sources.filter((source) => !source.folderPath).length,
        fileCount: totalFiles,
        totalSizeBytes,
        totalSizeGB: totalSizeBytes / (1024 ** 3),
        sources,
      },
    })
  } catch (error) {
    console.error('DASHBOARD SUMMARY ERROR:', error)
    return res.status(500).json({ success: false, message: 'Unable to retrieve dynamic Dashboard summary', error: error.message })
  }
})

// ==========================================
// GET: อ่านประวัติการสแกนจาก MySQL
// ==========================================

router.get('/history', async (req, res) => {
  try {
    const [rows] = await executeRows(`
      SELECT
        sr.id AS "scanResultId",
        s.id AS "scanId",
        s.started_at AS "startedAt",
        s.completed_at AS "endedAt",
        EXTRACT(EPOCH FROM (COALESCE(s.completed_at, NOW()) - s.started_at)) AS "durationSeconds",
        s.scan_status AS "overallStatus",
        sr.scan_status AS "resultStatus",
        sr.file_count AS "totalFiles",
        sr.error_message AS "errorMessage",
        bs.source_code AS "sourceId",
        bs.source_name AS source
      FROM backup_scan_results sr
      INNER JOIN backup_scans s
        ON sr.scan_id = s.id
      INNER JOIN backup_sources bs
        ON sr.source_id = bs.id
      WHERE bs.is_active = TRUE
      ORDER BY s.started_at DESC, sr.id DESC
      LIMIT 100
    `)

    const records = rows.map(row => {
      const startedAt = row.startedAt
        ? new Date(row.startedAt)
        : new Date()

      const dateCode = startedAt
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '')

      return {
        id: `BG-${dateCode}-${String(row.scanId).padStart(3, '0')}-${row.sourceId}`,
        scanResultId: row.scanResultId,
        scanId: row.scanId,
        source: row.source,
        sourceId: row.sourceId,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationSeconds: Number(row.durationSeconds || 0),
        totalFiles: Number(row.totalFiles || 0),
        successfulFiles:
          row.resultStatus === 'Success'
            ? Number(row.totalFiles || 0)
            : 0,
        warningFiles: 0,
        failedFiles: 0,
        result:
          row.resultStatus === 'Success'
            ? 'Success'
            : row.resultStatus === 'Failed'
              ? 'Failed'
              : 'Running',
        errorMessage: row.errorMessage || '',
        fileIssues: []
      }
    })

    res.json({
      success: true,
      total: records.length,
      data: records
    })
  } catch (error) {
    console.error('HISTORY API ERROR:', error)

    res.status(500).json({
      success: false,
      message: error.message
    })
  }
})

// ==========================================
// GET: Dashboard history (latest completed attempt per source per day)
// Keeps raw scan history untouched while preventing duplicate daily totals.
// ==========================================

router.get('/dashboard-history', async (req, res) => {
  try {
    const [rows] = await executeRows(`
      WITH ranked_daily_results AS (
        SELECT
          sr.id AS "scanResultId",
          s.id AS "scanId",
          s.started_at AS "startedAt",
          s.completed_at AS "endedAt",
          EXTRACT(EPOCH FROM (s.completed_at - s.started_at)) AS "durationSeconds",
          s.scan_status AS "overallStatus",
          sr.scan_status AS "resultStatus",
          sr.file_count AS "totalFiles",
          sr.error_message AS "errorMessage",
          bs.source_code AS "sourceId",
          bs.source_name AS source,
          ROW_NUMBER() OVER (
            PARTITION BY s.started_at::date, sr.source_id
            ORDER BY s.started_at DESC, s.id DESC, sr.id DESC
          ) AS daily_rank
        FROM backup_scan_results sr
        INNER JOIN backup_scans s
          ON s.id = sr.scan_id
        INNER JOIN backup_sources bs
          ON bs.id = sr.source_id
        WHERE bs.is_active = TRUE
          AND s.completed_at IS NOT NULL
      )
      SELECT
        "scanResultId",
        "scanId",
        "startedAt",
        "endedAt",
        "durationSeconds",
        "overallStatus",
        "resultStatus",
        "totalFiles",
        "errorMessage",
        "sourceId",
        source
      FROM ranked_daily_results
      WHERE daily_rank = 1
      ORDER BY "startedAt" DESC, "scanId" DESC, "scanResultId" DESC
      LIMIT 200
    `)

    const records = rows.map((row) => {
      const startedAt = row.startedAt ? new Date(row.startedAt) : null
      const dateCode = startedAt && !Number.isNaN(startedAt.getTime())
        ? startedAt.toISOString().slice(0, 10).replace(/-/g, '')
        : 'UNKNOWN'
      const resultStatus = row.resultStatus || 'Running'

      return {
        id: `BG-${dateCode}-${String(row.scanId).padStart(3, '0')}-${row.sourceId}`,
        scanResultId: row.scanResultId,
        scanId: row.scanId,
        source: row.source,
        sourceId: row.sourceId,
        startedAt: row.startedAt,
        endedAt: row.endedAt,
        durationSeconds: Number(row.durationSeconds || 0),
        totalFiles: Number(row.totalFiles || 0),
        successfulFiles: resultStatus === 'Success' ? Number(row.totalFiles || 0) : 0,
        warningFiles: 0,
        failedFiles: resultStatus === 'Failed' ? Number(row.totalFiles || 0) : 0,
        result: resultStatus,
        overallStatus: row.overallStatus || null,
        errorMessage: row.errorMessage || '',
        fileIssues: []
      }
    })

    res.json({ success: true, total: records.length, data: records })
  } catch (error) {
    console.error('DASHBOARD HISTORY API ERROR:', error)
    res.status(500).json({
      success: false,
      message: 'Unable to retrieve daily dashboard history',
      error: error.message
    })
  }
})

// ==========================================
// GET: อ่านรายละเอียดประวัติการสแกน
// ==========================================

router.get('/history/:id', async (req, res) => {
  try {
    const [rows] = await executeRows(`
      SELECT
        sr.id AS "scanResultId",
        s.id AS "scanId",
        s.started_at AS "startedAt",
        s.completed_at AS "endedAt",
        sr.scan_status AS "resultStatus",
        sr.file_count AS "totalFiles",
        sr.total_size_bytes AS "totalSizeBytes",
        sr.error_message AS "errorMessage",
        bs.source_code AS "sourceId",
        bs.source_name AS source
      FROM backup_scan_results sr
      INNER JOIN backup_scans s
        ON sr.scan_id = s.id
      INNER JOIN backup_sources bs
        ON sr.source_id = bs.id
      WHERE sr.id = ?
        AND bs.is_active = TRUE
      LIMIT 1
    `, [req.params.id])

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Scan history record not found'
      })
    }

    const record = rows[0]

    const [files] = await executeRows(`
      SELECT
        id,
        file_name AS "fileName",
        size_bytes AS "sizeBytes",
        modified_at AS "modifiedAt"
      FROM backup_files
      WHERE scan_result_id = ?
      ORDER BY file_name ASC
    `, [record.scanResultId])

    res.json({
      success: true,
      data: {
        ...record,
        totalFiles: Number(record.totalFiles || 0),
        totalSizeBytes: Number(record.totalSizeBytes || 0),
        result: record.resultStatus,
        files
      }
    })
  } catch (error) {
    console.error('HISTORY DETAIL API ERROR:', error)

    res.status(500).json({
      success: false,
      message: error.message
    })
  }
})

function formatBangkokDateCode(value) {
  if (!value) {
    return null
  }

  const date = new Date(value)

  if (Number.isNaN(date.getTime())) {
    return null
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value

  return year && month && day ? `${year}${month}${day}` : null
}

function buildReportId(startedAt, scanId, sourceCode) {
  const dateCode = formatBangkokDateCode(startedAt) || 'UNKNOWN'
  return `BG-${dateCode}-${String(scanId).padStart(3, '0')}-${sourceCode}`
}

function deriveSourceStatus(sourceResultStatus, fileCount, errorMessage) {
  if (sourceResultStatus === 'Success') {
    return Number(fileCount || 0) > 0 ? 'FOUND' : 'EMPTY'
  }

  if (sourceResultStatus === 'Running') {
    return 'RUNNING'
  }

  if (errorMessage === 'Backup source is not configured') {
    return 'NOT_CONFIGURED'
  }

  return 'UNAVAILABLE'
}

function normalizeReportResultStatus(resultStatus) {
  if (resultStatus === 'Success' || resultStatus === 'Failed') {
    return resultStatus
  }

  return 'Running'
}

function getEmptySizeMonitoringSummary(alertCount = null) {
  return {
    hasData: false,
    totalGroups: null,
    normalGroups: null,
    warningGroups: null,
    insufficientGroups: null,
    alertCount
  }
}

async function getVerifiedSizeMonitoringForResults(rows) {
  const monitoringByResult = new Map()

  if (!rows.length) {
    return monitoringByResult
  }

  const scanResultIds = rows.map((row) => row.scanResultId)
  const placeholders = scanResultIds.map(() => '?').join(', ')
  const [fileRows] = await executeRows(`
    SELECT
      bf.scan_result_id AS "scanResultId",
      bf.file_name AS "fileName",
      bf.file_path AS "filePath"
    FROM backup_files bf
    WHERE bf.scan_result_id IN (${placeholders})
  `, scanResultIds)

  const [checkRows] = await executeRows(`
    SELECT
      checks.scan_result_id AS "scanResultId",
      checks.source_id AS "sourceId",
      checks.group_key AS "groupKey",
      checks.previous_status AS "previousStatus",
      checks.average_status AS "averageStatus"
    FROM backup_size_checks checks
    WHERE checks.scan_result_id IN (${placeholders})
    ORDER BY checks.scan_result_id, checks.id
  `, scanResultIds)

  const scanSourcePairs = new Map()

  for (const row of rows) {
    const pairKey = `${String(row.scanId)}\u0000${String(row.sourceDatabaseId)}`
    scanSourcePairs.set(pairKey, {
      scanId: row.scanId,
      sourceId: row.sourceDatabaseId
    })
  }

  const pairs = [...scanSourcePairs.values()]
  const pairConditions = pairs
    .map(() => '(alerts.scan_id = ? AND alerts.source_id = ?)')
    .join(' OR ')
  const pairParams = pairs.flatMap(({ scanId, sourceId }) => [
    scanId,
    sourceId
  ])
  const [alertRows] = await executeRows(`
    SELECT
      alerts.scan_id AS "scanId",
      alerts.source_id AS "sourceId",
      alerts.group_key AS "groupKey"
    FROM backup_size_alerts alerts
    WHERE ${pairConditions}
  `, pairParams)

  const validGroupsByResult = new Map()
  const rowByResultId = new Map()
  const resultIdsByScanSource = new Map()

  for (const row of rows) {
    const resultKey = String(row.scanResultId)
    rowByResultId.set(resultKey, row)
    const pairKey = `${String(row.scanId)}\u0000${String(row.sourceDatabaseId)}`
    let pairResultIds = resultIdsByScanSource.get(pairKey)

    if (!pairResultIds) {
      pairResultIds = []
      resultIdsByScanSource.set(pairKey, pairResultIds)
    }

    pairResultIds.push(resultKey)
  }

  for (const file of fileRows) {
    if (
      file.fileName === null ||
      file.fileName === undefined ||
      file.filePath === null ||
      file.filePath === undefined
    ) {
      continue
    }

    const resultKey = String(file.scanResultId)
    let groupKeys = validGroupsByResult.get(resultKey)

    if (!groupKeys) {
      groupKeys = new Set()
      validGroupsByResult.set(resultKey, groupKeys)
    }

    groupKeys.add(buildGroupKey(file.filePath, file.fileName))
    groupKeys.add(buildLegacyGroupKey(file.filePath, file.fileName))
  }

  const countsByResult = new Map()
  const seenCheckKeys = new Set()

  for (const check of checkRows) {
    const resultKey = String(check.scanResultId)
    const parentRow = rowByResultId.get(resultKey)

    if (
      !parentRow ||
      String(check.sourceId) !== String(parentRow.sourceDatabaseId)
    ) {
      continue
    }

    const validGroups = validGroupsByResult.get(resultKey)

    if (!validGroups || !validGroups.has(check.groupKey)) {
      continue
    }

    const dedupeKey = `${resultKey}\u0000${check.groupKey}`

    if (seenCheckKeys.has(dedupeKey)) {
      continue
    }

    seenCheckKeys.add(dedupeKey)

    let counts = countsByResult.get(resultKey)

    if (!counts) {
      counts = {
        totalGroups: 0,
        normalGroups: 0,
        warningGroups: 0,
        insufficientGroups: 0
      }
      countsByResult.set(resultKey, counts)
    }

    counts.totalGroups += 1

    if (
      check.previousStatus === 'Warning' ||
      check.averageStatus === 'Warning'
    ) {
      counts.warningGroups += 1
    } else if (
      check.previousStatus === 'Insufficient' ||
      check.averageStatus === 'Insufficient'
    ) {
      counts.insufficientGroups += 1
    } else if (
      check.previousStatus === 'Normal' &&
      check.averageStatus === 'Normal'
    ) {
      counts.normalGroups += 1
    }
  }

  const alertsByScanSource = new Map()
  const seenAlertKeys = new Set()

  for (const alert of alertRows) {
    const pairKey = `${String(alert.scanId)}\u0000${String(alert.sourceId)}`
    const matchingResultIds = resultIdsByScanSource.get(pairKey) || []
    const matchesScanResultFiles = matchingResultIds.some((resultKey) =>
      validGroupsByResult.get(resultKey)?.has(alert.groupKey)
    )

    if (!matchesScanResultFiles) {
      continue
    }

    const dedupeKey = `${pairKey}\u0000${alert.groupKey}`

    if (seenAlertKeys.has(dedupeKey)) {
      continue
    }

    seenAlertKeys.add(dedupeKey)
    alertsByScanSource.set(pairKey, (alertsByScanSource.get(pairKey) || 0) + 1)
  }

  for (const row of rows) {
    const resultKey = String(row.scanResultId)
    const pairKey = `${String(row.scanId)}\u0000${String(row.sourceDatabaseId)}`
    const counts = countsByResult.get(resultKey)
    const alertCount = alertsByScanSource.get(pairKey) || 0

    if (!counts || counts.totalGroups === 0) {
      monitoringByResult.set(
        resultKey,
        getEmptySizeMonitoringSummary(alertCount > 0 ? alertCount : null)
      )
      continue
    }

    monitoringByResult.set(resultKey, {
      hasData: true,
      totalGroups: counts.totalGroups,
      normalGroups: counts.normalGroups,
      warningGroups: counts.warningGroups,
      insufficientGroups: counts.insufficientGroups,
      alertCount
    })
  }

  return monitoringByResult
}

function mapReportRecord(row, sizeMonitoring) {
  const sourceResultStatus = normalizeReportResultStatus(row.sourceResultStatus)
  const totalFiles = Number(row.totalFiles || 0)
  const totalSizeBytes =
    row.totalSizeBytes === null || row.totalSizeBytes === undefined
      ? null
      : Number(row.totalSizeBytes)

  return {
    id: buildReportId(row.startedAt, row.scanId, row.sourceId),
    scanResultId: row.scanResultId,
    scanId: row.scanId,
    source: row.source,
    sourceId: row.sourceId,
    sourceIsActive: row.sourceIsActive === 1 || row.sourceIsActive === true,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationSeconds:
      row.durationSeconds === null || row.durationSeconds === undefined
        ? null
        : Number(row.durationSeconds),
    overallStatus: row.overallStatus || null,
    sourceResultStatus,
    sourceStatus: deriveSourceStatus(
      sourceResultStatus,
      totalFiles,
      row.errorMessage
    ),
    totalFiles,
    totalSizeBytes,
    errorMessage: row.errorMessage || '',
    sizeMonitoring: sizeMonitoring || getEmptySizeMonitoringSummary()
  }
}

router.get('/reports', async (req, res) => {
  const pagination = getMonitoringPagination({
    limit: req.query.limit ?? '100',
    offset: req.query.offset ?? '0'
  })

  if (!pagination) {
    return res.status(400).json({
      success: false,
      message: 'limit must be between 1 and 500 and offset must be a non-negative integer'
    })
  }

  try {
    const [scanSummaryRows] = await executeRows(`
      SELECT
        COUNT(*) AS "totalScans",
        COUNT(*) FILTER (WHERE scan_status = 'Success') AS "successCount",
        COUNT(*) FILTER (WHERE scan_status = 'Partial') AS "partialCount",
        COUNT(*) FILTER (WHERE scan_status = 'Failed') AS "failedCount",
        COUNT(*) FILTER (WHERE scan_status = 'Running') AS "runningCount"
      FROM backup_scans scans
      WHERE EXISTS (
        SELECT 1
        FROM backup_scan_results sr
        INNER JOIN backup_sources bs
          ON bs.id = sr.source_id
        WHERE sr.scan_id = scans.id
          AND bs.is_active = TRUE
      )
    `)

    const [resultSummaryRows] = await executeRows(`
      SELECT
        COUNT(*) AS "totalSourceResults",
        COALESCE(SUM(file_count), 0) AS "totalFilesDiscovered",
        COALESCE(SUM(total_size_bytes), 0) AS "totalSizeBytes",
        COUNT(*) FILTER (WHERE scan_status = 'Success') AS "successCount",
        COUNT(*) FILTER (WHERE scan_status = 'Failed') AS "failedCount",
        COUNT(*) FILTER (WHERE scan_status = 'Running') AS "runningCount"
      FROM backup_scan_results sr
      INNER JOIN backup_sources bs
        ON bs.id = sr.source_id
      WHERE bs.is_active = TRUE
    `)

    const [sizeCheckSummaryRows] = await executeRows(`
      SELECT
        COUNT(*) AS "totalGroups",
        COUNT(*) FILTER (
          WHERE checks.previous_status = 'Warning' OR checks.average_status = 'Warning'
        ) AS "warningGroups",
        COUNT(*) FILTER (
          WHERE checks.previous_status <> 'Warning'
            AND checks.average_status <> 'Warning'
            AND (
              checks.previous_status = 'Insufficient'
              OR checks.average_status = 'Insufficient'
            )
        ) AS "insufficientGroups",
        COUNT(*) FILTER (
          WHERE checks.previous_status = 'Normal'
            AND checks.average_status = 'Normal'
        ) AS "normalGroups"
      FROM backup_size_checks checks
      INNER JOIN backup_scan_results results
        ON results.id = checks.scan_result_id
        AND results.source_id = checks.source_id
      INNER JOIN backup_scans scans
        ON scans.id = results.scan_id
      INNER JOIN backup_sources sources
        ON sources.id = results.source_id
      WHERE sources.is_active = TRUE
        AND EXISTS (
          SELECT 1
          FROM backup_files bf
          WHERE bf.scan_result_id = checks.scan_result_id
        )
    `)

    const [sourceOptions] = await executeRows(`
      SELECT
        source_code AS "sourceId",
        source_name AS "sourceName"
      FROM backup_sources
      WHERE is_active = TRUE
      ORDER BY id
    `)

    const [rows] = await executeRows(`
      SELECT
        sr.id AS "scanResultId",
        s.id AS "scanId",
        s.started_at AS "startedAt",
        s.completed_at AS "endedAt",
        EXTRACT(EPOCH FROM (s.completed_at - s.started_at)) AS "durationSeconds",
        s.scan_status AS "overallStatus",
        sr.scan_status AS "sourceResultStatus",
        sr.file_count AS "totalFiles",
        sr.total_size_bytes AS "totalSizeBytes",
        sr.error_message AS "errorMessage",
        bs.id AS "sourceDatabaseId",
        bs.source_code AS "sourceId",
        bs.source_name AS source,
        bs.is_active AS "sourceIsActive"
      FROM backup_scan_results sr
      INNER JOIN backup_scans s
        ON sr.scan_id = s.id
      INNER JOIN backup_sources bs
        ON sr.source_id = bs.id
      WHERE bs.is_active = TRUE
      ORDER BY s.started_at DESC, sr.id DESC
      LIMIT ? OFFSET ?
    `, [pagination.limit, pagination.offset])

    const monitoringByResult = await getVerifiedSizeMonitoringForResults(rows)
    const records = rows.map((row) =>
      mapReportRecord(
        row,
        monitoringByResult.get(String(row.scanResultId))
      )
    )

    const scanSummary = scanSummaryRows[0] || {}
    const resultSummary = resultSummaryRows[0] || {}
    const sizeCheckSummary = sizeCheckSummaryRows[0] || {}
    const totalSourceResults = Number(resultSummary.totalSourceResults || 0)
    const totalCheckedGroups = Number(sizeCheckSummary.totalGroups || 0)

    res.json({
      success: true,
      total: totalSourceResults,
      summary: {
        totalScans: Number(scanSummary.totalScans || 0),
        totalSourceResults,
        totalFilesDiscovered:
          totalSourceResults > 0
            ? Number(resultSummary.totalFilesDiscovered || 0)
            : null,
        totalSizeBytes:
          totalSourceResults > 0
            ? Number(resultSummary.totalSizeBytes || 0)
            : null,
        scanStatusCounts: {
          success: Number(scanSummary.successCount || 0),
          partial: Number(scanSummary.partialCount || 0),
          failed: Number(scanSummary.failedCount || 0),
          running: Number(scanSummary.runningCount || 0)
        },
        sourceResultCounts: {
          success: Number(resultSummary.successCount || 0),
          failed: Number(resultSummary.failedCount || 0),
          running: Number(resultSummary.runningCount || 0)
        },
        sizeMonitoring:
          totalCheckedGroups > 0
            ? {
                hasData: true,
                totalGroups: totalCheckedGroups,
                normalGroups: Number(sizeCheckSummary.normalGroups || 0),
                warningGroups: Number(sizeCheckSummary.warningGroups || 0),
                insufficientGroups: Number(
                  sizeCheckSummary.insufficientGroups || 0
                )
              }
            : getEmptySizeMonitoringSummary()
      },
      sourceOptions,
      data: records
    })
  } catch (error) {
    console.error('REPORTS API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve backup reports',
      error: error.message
    })
  }
})

router.get('/reports/:id', async (req, res) => {
  const idText = String(req.params.id || '')
  const numericId = Number(idText)

  if (!/^[1-9]\d*$/.test(idText) || !Number.isSafeInteger(numericId)) {
    return res.status(400).json({
      success: false,
      message: 'Report ID must be a positive integer'
    })
  }

  try {
    const [rows] = await executeRows(`
      SELECT
        sr.id AS "scanResultId",
s.id AS "scanId",
s.started_at AS "startedAt",
        s.completed_at AS "endedAt",
        EXTRACT(EPOCH FROM (COALESCE(s.completed_at, NOW()) - s.started_at)) AS "durationSeconds",
        s.scan_status AS "overallStatus",
        sr.scan_status AS "sourceResultStatus",
        sr.file_count AS "totalFiles",
        sr.total_size_bytes AS "totalSizeBytes",
        sr.error_message AS "errorMessage",
        bs.id AS "sourceDatabaseId",
        bs.source_code AS "sourceId",
        bs.source_name AS source,
        bs.is_active AS "sourceIsActive"
      FROM backup_scan_results sr
      INNER JOIN backup_scans s
        ON sr.scan_id = s.id
      INNER JOIN backup_sources bs
        ON sr.source_id = bs.id
      WHERE sr.id = ?
        AND bs.is_active = TRUE
      LIMIT 1
    `, [numericId])

    if (!rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Report record not found'
      })
    }

    const row = rows[0]
    const monitoringByResult = await getVerifiedSizeMonitoringForResults([row])
    const [files] = await executeRows(`
      SELECT
        id,
        file_name AS "fileName",
        size_bytes AS "sizeBytes",
        modified_at AS "modifiedAt"
      FROM backup_files
      WHERE scan_result_id = ?
      ORDER BY file_name ASC
    `, [row.scanResultId])

    res.json({
      success: true,
      data: {
        ...mapReportRecord(
          row,
          monitoringByResult.get(String(row.scanResultId))
        ),
        files: files.map((file) => ({
          id: file.id,
          fileName: file.fileName,
          sizeBytes: Number(file.sizeBytes || 0),
          modifiedAt: file.modifiedAt
        }))
      }
    })
  } catch (error) {
    console.error('REPORT DETAIL API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve report details',
      error: error.message
    })
  }
})

// ==========================================
// GET: ผลตรวจขนาด Backup และรายการแจ้งเตือน
// ==========================================

router.get('/size-monitoring/checks', async (req, res) => {
  const pagination = getMonitoringPagination(req.query)
  const filters = getMonitoringFilters(req.query)

  if (!pagination) {
    return res.status(400).json({
      success: false,
      message: 'limit must be between 1 and 500 and offset must be a non-negative integer'
    })
  }

  if (!filters) {
    return res.status(400).json({
      success: false,
      message: 'Invalid monitoring filters'
    })
  }

  try {
    const [scanRows] = await executeRows(`
      SELECT
        scans.id AS "scanId",
        scans.started_at AS "scannedAt",
        TO_CHAR(scans.started_at, 'YYYY-MM-DD') AS "scanDate",
        scans.scan_status AS "overallStatus",
        results.id AS "scanResultId",
        results.source_id AS "sourceId",
        sources.source_code AS "sourceCode",
        sources.source_name AS "sourceName",
        results.scan_status AS "resultStatus",
        COUNT(checks.id) AS "groupCount"
      FROM backup_scans scans
      LEFT JOIN backup_scan_results results
        ON results.scan_id = scans.id
      LEFT JOIN backup_sources sources
        ON sources.id = results.source_id
      LEFT JOIN backup_size_checks checks
        ON checks.scan_result_id = results.id
      WHERE scans.completed_at IS NOT NULL
      GROUP BY
        scans.id,
        scans.started_at,
        scans.scan_status,
        results.id,
        results.source_id,
        sources.source_code,
        sources.source_name,
        results.scan_status
      ORDER BY scans.started_at DESC, scans.id DESC, results.id DESC
    `)
    const scanOptionsById = new Map()

    for (const row of scanRows) {
      const scanId = String(row.scanId)
      let scan = scanOptionsById.get(scanId)

      if (!scan) {
        scan = {
          scanId: row.scanId,
          scannedAt: row.scannedAt,
          scanDate: row.scanDate,
          overallStatus: row.overallStatus,
          groupCount: 0,
          sources: []
        }
        scanOptionsById.set(scanId, scan)
      }

      if (row.scanResultId !== null) {
        scan.groupCount += Number(row.groupCount || 0)
        scan.sources.push({
          sourceId: row.sourceId,
          sourceCode: row.sourceCode,
          sourceName: row.sourceName,
          status: row.resultStatus,
          groupCount: Number(row.groupCount || 0)
        })
      }
    }

    const scanOptions = [...scanOptionsById.values()]
    const latestScan = scanOptions[0] || null
    const sourceOptionsByCode = new Map()

    for (const scan of scanOptions) {
      for (const source of scan.sources) {
        if (!sourceOptionsByCode.has(source.sourceCode)) {
          sourceOptionsByCode.set(source.sourceCode, {
            sourceCode: source.sourceCode,
            sourceName: source.sourceName
          })
        }
      }
    }

    const [totalRows] = await executeRows(`
      SELECT COUNT(*) AS "totalChecks"
      FROM backup_size_checks
    `)
    const { clause, params } = getMonitoringWhere(
      filters,
      latestScan ? latestScan.scanId : null
    )
    const [summaryRows] = await executeRows(`
      SELECT
        COUNT(*) AS total,
        COUNT(*) FILTER (
          WHERE previous_status = 'Warning' OR average_status = 'Warning'
        ) AS "warningCount",
        COUNT(*) FILTER (
          WHERE previous_status <> 'Warning'
            AND average_status <> 'Warning'
            AND (
              previous_status = 'Insufficient'
              OR average_status = 'Insufficient'
            )
        ) AS "insufficientCount",
        COUNT(*) FILTER (
          WHERE previous_status = 'Normal'
            AND average_status = 'Normal'
        ) AS "normalCount"
      FROM backup_size_checks checks
      INNER JOIN backup_scan_results results
        ON results.id = checks.scan_result_id
      INNER JOIN backup_scans scans
        ON scans.id = results.scan_id
      INNER JOIN backup_sources sources
        ON sources.id = checks.source_id
      ${clause}
    `, params)

    const [rows] = await executeRows(`
      SELECT
        checks.id,
        checks.scan_result_id AS "scanResultId",
        checks.source_id AS "sourceId",
        sources.source_code AS "sourceCode",
        sources.source_name AS "sourceName",
        checks.group_key AS "groupKey",
        checks.current_size_bytes AS "currentSizeBytes",
        checks.previous_size_bytes AS "previousSizeBytes",
        checks.average_7d_size_bytes AS "average7dSizeBytes",
        checks.change_vs_previous_pct AS "changeVsPreviousPct",
        checks.change_vs_avg7_pct AS "changeVsAvg7Pct",
        checks.previous_status AS "previousStatus",
        checks.average_status AS "averageStatus",
        TO_CHAR(scans.started_at, 'YYYY-MM-DD') AS "scanDate",
        checks.checked_at AS "checkedAt",
        scans.id AS "scanId",
        scans.started_at AS "scannedAt"
      FROM backup_size_checks checks
      INNER JOIN backup_scan_results results
        ON results.id = checks.scan_result_id
      INNER JOIN backup_scans scans
        ON scans.id = results.scan_id
      INNER JOIN backup_sources sources
        ON sources.id = checks.source_id
      ${clause}
      ORDER BY scans.started_at DESC, checks.id DESC
      LIMIT ? OFFSET ?
    `, [...params, pagination.limit, pagination.offset])
    // Count distinct historical scan days per source/group from successful scans.
    // Use nested Maps (source -> date -> group) to avoid composite-key collisions
    // and select exactly one, newest successful scan result per source/day.
    const sourceIds = [...new Set(rows.map((row) => String(row.sourceId)))]
    const scanDates = rows.map((row) => row.scanDate).filter(Boolean).sort()
    const historyBySourceDay = new Map()

    if (sourceIds.length && scanDates.length) {
      const historyRows = (
        await pool.query(
          `SELECT
             sr.source_id AS "sourceId",
             sr.id AS "scanResultId",
             TO_CHAR(s.started_at, 'YYYY-MM-DD') AS "scanDate",
             bf.file_name AS "fileName",
             bf.file_path AS "filePath",
             bf.size_bytes AS "sizeBytes"
           FROM backup_scan_results sr
           INNER JOIN backup_scans s
             ON s.id = sr.scan_id
           INNER JOIN backup_files bf
             ON bf.scan_result_id = sr.id
           WHERE sr.source_id = ANY($1::int[])
             AND sr.scan_status = 'Success'
             AND s.completed_at IS NOT NULL
             AND s.started_at::date >= $2::date - INTERVAL '7 days'
             AND s.started_at::date < $3::date
           ORDER BY sr.source_id, s.started_at DESC, sr.id DESC, bf.id ASC`,
          [sourceIds.map(Number), scanDates[0], scanDates[scanDates.length - 1]]
        )
      ).rows

      for (const history of historyRows) {
        const sourceKey = String(history.sourceId)
        const dateKey = String(history.scanDate).slice(0, 10)
        let sourceDays = historyBySourceDay.get(sourceKey)
        if (!sourceDays) {
          sourceDays = new Map()
          historyBySourceDay.set(sourceKey, sourceDays)
        }

        let day = sourceDays.get(dateKey)
        if (!day) {
          day = { scanResultId: String(history.scanResultId), groups: new Set() }
          sourceDays.set(dateKey, day)
        }

        // Rows are newest-first, so only files from the newest successful scan
        // result for that source/day are counted.
        if (day.scanResultId !== String(history.scanResultId)) continue
        if (!history.fileName || !history.filePath || history.sizeBytes === null) continue

        day.groups.add(buildGroupKey(history.filePath, history.fileName))
        day.groups.add(buildLegacyGroupKey(history.filePath, history.fileName))
      }
    }

    const checks = rows.map((row) => {
      const currentDate = row.scanDate
      let sampleDays = 0
      const sourceDays = historyBySourceDay.get(String(row.sourceId))
      if (currentDate && sourceDays) {
        const current = new Date(`${String(currentDate).slice(0, 10)}T00:00:00.000Z`)
        for (let daysAgo = 1; daysAgo <= 7; daysAgo += 1) {
          const date = new Date(current.getTime() - daysAgo * 86400000)
            .toISOString()
            .slice(0, 10)
          const day = sourceDays.get(date)
          if (day?.groups.has(row.groupKey)) sampleDays += 1
        }
      }
      return { ...row, averageSampleDays: sampleDays }
    })
    const checksWithLastModified = await addLastModifiedAtToChecks(checks)

    const summary = summaryRows[0]

    res.json({
      success: true,
      total: Number(summary.total || 0),
      totalChecks: Number(totalRows[0].totalChecks || 0),
      summary: {
        warnings: Number(summary.warningCount || 0),
        insufficient: Number(summary.insufficientCount || 0),
        normal: Number(summary.normalCount || 0)
      },
      latestScan,
      scanOptions,
      sourceOptions: [...sourceOptionsByCode.values()],
      data: checksWithLastModified
    })
  } catch (error) {
    console.error('BACKUP SIZE CHECKS API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve Backup Size Monitoring checks',
      error: error.message
    })
  }
})

router.get('/notifications', async (req, res) => {
  const pagination = getMonitoringPagination(req.query)

  if (!pagination) {
    return res.status(400).json({
      success: false,
      message: 'limit must be between 1 and 500 and offset must be a non-negative integer'
    })
  }

  try {
    const alerts = await getBackupSizeAlerts(pagination)

    res.json({
      success: true,
      total: alerts.total,
      data: alerts.data
    })
  } catch (error) {
    console.error('BACKUP NOTIFICATIONS API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve Backup notifications',
      error: error.message
    })
  }
})

router.get('/size-monitoring/alerts', async (req, res) => {
  const pagination = getMonitoringPagination(req.query)

  if (!pagination) {
    return res.status(400).json({
      success: false,
      message: 'limit must be between 1 and 500 and offset must be a non-negative integer'
    })
  }

  try {
    const alerts = await getBackupSizeAlerts(pagination)
    const data = await addDisplayNamesToAlerts(alerts.data)

    res.json({
      success: true,
      total: alerts.total,
      data
    })
  } catch (error) {
    console.error('BACKUP SIZE ALERTS API ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to retrieve Backup Size Monitoring alerts',
      error: error.message
    })
  }
})

// ==========================================
// POST: สแกน Backup และบันทึกลงฐานข้อมูล
// ==========================================

// Keep one PostgreSQL session-level advisory lock for the entire scan request.
// This prevents manual and scheduled requests (including requests from another
// backend process) from running two scans at the same time.
const BACKUP_SCAN_LOCK_KEY = '8427010801'

async function acquireBackupScanLock(req, res, next) {
  let lockClient

  try {
    lockClient = await pool.connect()
    const lockResult = await lockClient.query(
      'SELECT pg_try_advisory_lock($1::bigint) AS locked',
      [BACKUP_SCAN_LOCK_KEY]
    )

    if (!lockResult.rows[0]?.locked) {
      lockClient.release()
      return res.status(409).json({
        success: false,
        code: 'SCAN_ALREADY_RUNNING',
        message: 'A backup scan is already running. Please wait for it to finish.',
      })
    }

    // If the previous process stopped unexpectedly, its PostgreSQL session lock
    // is gone. At this point no other scan can hold the lock, so stale Running
    // rows can safely be marked as failed before starting a new scan.
    await pool.query(`
      UPDATE backup_scans
      SET scan_status = 'Failed',
          completed_at = NOW(),
          error_message = COALESCE(error_message, 'Scan interrupted before completion; marked Failed during recovery.')
      WHERE scan_status = 'Running'
    `)

    req.backupScanLockClient = lockClient
    let released = false

    const releaseLock = async () => {
      if (released) return
      released = true
      try {
        await lockClient.query(
          'SELECT pg_advisory_unlock($1::bigint)',
          [BACKUP_SCAN_LOCK_KEY]
        )
      } catch (error) {
        console.error('[Backup Scan] Unable to release advisory lock:', error.message)
      } finally {
        lockClient.release()
      }
    }

    res.once('finish', releaseLock)
    res.once('close', releaseLock)
    return next()
  } catch (error) {
    if (lockClient) lockClient.release()
    console.error('[Backup Scan] Unable to acquire scan lock:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to prepare backup scan.',
      error: error.message,
    })
  }
}


// ==========================================
// GET: ตรวจสอบไฟล์จากผล Scan ล่าสุด โดยไม่สร้าง Scan หรือเขียนฐานข้อมูล
// ==========================================
function normalizeRestorePath(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/')
    .replace(/\/$/, '')
    .toLowerCase()
}

router.get('/restore-verification', async (req, res) => {
  try {
    // Collect dates that have a recorded scan result. Some older scan rows
    // may have a terminal scan_status even when completed_at was not populated.
    const [dateRows] = await executeRows(`
      SELECT DISTINCT TO_CHAR(s.started_at::date, 'YYYY-MM-DD') AS "scanDate"
      FROM backup_scans s
      INNER JOIN backup_scan_results sr ON sr.scan_id = s.id
      WHERE s.started_at IS NOT NULL
      ORDER BY "scanDate" DESC
    `)
    const availableDates = dateRows.map((row) => row.scanDate)
    const requestedDate = String(req.query.date || '').trim()
    if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid date. Use YYYY-MM-DD.'
      })
    }
    const selectedDate = requestedDate || availableDates[0] || null

    if (!selectedDate || !availableDates.includes(selectedDate)) {
      return res.json({
        success: true,
        checkedAt: new Date().toISOString(),
        selectedDate: selectedDate || '',
        availableDates,
        summary: { total: 0, passed: 0, failed: 0, notVerified: 0 },
        data: []
      })
    }

    // Pick the latest saved scan for every source with a saved result on this date.
    const [storedRows] = await executeRows(`
      SELECT
        bs.id AS "sourceDbId",
        bs.source_code AS "sourceId",
        bs.source_name AS "sourceName",
        bs.storage_type AS "storageType",
        bs.folder_path AS "folderPath",
        bs.onedrive_user AS "onedriveUser",
        bs.location,
        latest.scan_id AS "scanId",
        latest.scan_result_id AS "scanResultId",
        latest.started_at AS "scannedAt",
        bf.id AS "fileId",
        bf.file_name AS "fileName",
        bf.file_path AS "filePath",
        bf.size_bytes AS "sizeBytes"
      FROM backup_sources bs
      LEFT JOIN LATERAL (
        SELECT
          sr.id AS scan_result_id,
          sr.scan_id,
          s.started_at
        FROM backup_scan_results sr
        INNER JOIN backup_scans s ON s.id = sr.scan_id
        WHERE sr.source_id = bs.id
          AND s.started_at::date = ?::date
        ORDER BY s.started_at DESC, s.id DESC, sr.id DESC
        LIMIT 1
      ) latest ON TRUE
      LEFT JOIN backup_files bf
        ON bf.scan_result_id = latest.scan_result_id
      WHERE latest.scan_result_id IS NOT NULL
      ORDER BY bs.id, bf.file_name
    `, [selectedDate])

    if (!storedRows.length) {
      return res.json({
        success: true,
        checkedAt: new Date().toISOString(),
        selectedDate,
        availableDates,
        summary: { total: 0, passed: 0, failed: 0, notVerified: 0 },
        data: []
      })
    }

    const sourceMap = new Map()
    for (const row of storedRows) {
      const key = String(row.sourceDbId)
      if (!sourceMap.has(key)) {
        sourceMap.set(key, {
          sourceDbId: row.sourceDbId,
          sourceId: row.sourceId,
          sourceName: row.sourceName,
          storageType: String(row.storageType || (
            row.sourceId === 'CLOUD' ? 'ONEDRIVE' :
            row.sourceId === 'HQ-SHARE' ? 'NETWORK' : ''
          )).trim().toUpperCase(),
          folderPath: String(row.folderPath || '').trim(),
          onedriveUser: String(row.onedriveUser || (row.sourceId === 'CLOUD' ? process.env.ONEDRIVE_USER || '' : '')).trim(),
          location: String(row.location || '').trim(),
          files: []
        })
      }
      if (row.fileId !== null && row.fileId !== undefined) {
        sourceMap.get(key).files.push({
          fileId: row.fileId,
          scanId: row.scanId,
          scannedAt: row.scannedAt,
          fileName: row.fileName,
          filePath: row.filePath,
          sizeBytes: Number(row.sizeBytes || 0)
        })
      }
    }

    const sources = [...sourceMap.values()]
    const liveFilesBySource = new Map()
    const sourceErrors = new Map()

    // Read each OneDrive account/folder independently; never reuse another source's inventory.
    const oneDriveSources = sources.filter(source => source.storageType === 'ONEDRIVE')
    for (const source of oneDriveSources) {
      try {
        const account = source.onedriveUser || (source.sourceId === 'CLOUD' ? process.env.ONEDRIVE_USER : '')
        if (!account) throw new Error('OneDrive account is not configured for this source.')
        const liveOneDriveFiles = await getOneDriveBackupFiles(source.folderPath, account)
        liveFilesBySource.set(String(source.sourceDbId), new Map(
          liveOneDriveFiles.map(file => [
            normalizeRestorePath(file.relativePath),
            Number(file.size || 0)
          ])
        ))
      } catch (error) {
        sourceErrors.set(String(source.sourceDbId), error.message || 'Unable to access OneDrive')
      }
    }

    // Read-only Network Share inventory. This does not insert scan history.
    const networkSources = sources.filter(source => source.storageType === 'NETWORK')
    if (networkSources.length) {
      const scanInputs = networkSources.map(source => ({
        id: source.sourceId,
        name: source.sourceName,
        path: source.folderPath || source.location,
        followSymbolicLinks: true
      }))
      const networkResults = await scanAllBackupFiles(scanInputs)
      for (const source of networkSources) {
        const result = networkResults.sources.find(
          item => String(item.sourceId) === String(source.sourceId)
        )
        if (!result || result.status === 'UNAVAILABLE') {
          sourceErrors.set(
            String(source.sourceDbId),
            result?.message || 'Unable to access Network Share'
          )
          continue
        }
        const sourceFiles = networkResults.files.filter(
          file => String(file.sourceId) === String(source.sourceId)
        )
        liveFilesBySource.set(
          String(source.sourceDbId),
          new Map(sourceFiles.map(file => [
            normalizeRestorePath(file.filePath),
            Number(file.sizeBytes || 0)
          ]))
        )
      }
    }

    const data = []
    for (const source of sources) {
      const sourceKey = String(source.sourceDbId)
      const liveMap = liveFilesBySource.get(sourceKey)
      const sourceError = sourceErrors.get(sourceKey)

      for (const file of source.files) {
        let status = 'NOT_VERIFIED'
        let reason = 'Live source could not be checked.'

        if (sourceError) {
          reason = sourceError
        } else if (!liveMap) {
          reason = source.storageType
            ? 'No live inventory is available for this source.'
            : 'Source storage type is not configured.'
        } else {
          const liveSize = liveMap.get(normalizeRestorePath(file.filePath))
          if (liveSize === undefined) {
            status = 'FAILED'
            reason = 'File was not found at the source location.'
          } else if (liveSize <= 0) {
            status = 'FAILED'
            reason = 'The source file is empty (0 bytes).'
          } else if (liveSize !== file.sizeBytes) {
            status = 'FAILED'
            reason = `File size differs from the saved scan for ${selectedDate} (${liveSize} bytes currently available).`
          } else {
            status = 'VALIDATION_PASSED'
            reason = `File is accessible and its size matches the saved scan for ${selectedDate}.`
          }
        }

        data.push({
          fileId: file.fileId,
          scanId: file.scanId,
          scannedAt: file.scannedAt,
          sourceId: source.sourceId,
          sourceName: source.sourceName,
          fileName: file.fileName,
          filePath: file.filePath,
          sizeBytes: file.sizeBytes,
          status,
          reason
        })
      }
    }

    const summary = {
      total: data.length,
      passed: data.filter(file => file.status === 'VALIDATION_PASSED').length,
      failed: data.filter(file => file.status === 'FAILED').length,
      notVerified: data.filter(file => file.status === 'NOT_VERIFIED').length
    }

    return res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      selectedDate,
      availableDates,
      summary,
      data
    })
  } catch (error) {
    console.error('RESTORE VERIFICATION ERROR:', error)
    return res.status(500).json({
      success: false,
      message: 'Unable to verify backup files',
      error: error.message
    })
  }
})

router.post('/scan', acquireBackupScanLock, async (req, res) => {
  let scanId

  try {
    console.log('====================================')
    console.log('Starting BackupGuard scan...')
    console.log('====================================')

        // 1. ตรวจสอบ Source ที่ต้องการสแกน
    const requestedSourceId = req.body?.sourceId
      ? String(req.body.sourceId).trim()
      : null

    if (
      requestedSourceId &&
      !/^[A-Z0-9-]{1,80}$/.test(requestedSourceId)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Backup Source ID',
      })
    }

    // 2. อ่านเฉพาะ Source ที่ร้องขอ หรือทุก Source หากไม่ได้ระบุ
    const databaseSourcesResult = await pool.query(
      `SELECT
         id,
         source_code,
         source_name,
         storage_type,
         folder_path,
         onedrive_user,
         location
       FROM backup_sources
       WHERE is_active = TRUE
         AND ($1::text IS NULL OR source_code = $1)
       ORDER BY id`,
      [requestedSourceId]
    )

    const databaseSources = databaseSourcesResult.rows

    if (requestedSourceId && databaseSources.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Backup Source not found or inactive',
      })
    }

    // 3. สร้างรายการ Scan หลังจากตรวจสอบ Source แล้ว
    const scanInsert = await pool.query(
      `INSERT INTO backup_scans
        (started_at, scan_status, total_files, total_size_bytes)
       VALUES (NOW(), 'Running', 0, 0)
       RETURNING id`
    )

    scanId = scanInsert.rows[0].id

    const sourceIds = new Map(databaseSources.map((source) => [
      source.source_code, Number(source.id)
    ]))

    const allFiles = []
    const allSources = []

    // 3. สแกน Source ตามประเภทพื้นที่จัดเก็บที่ตั้งค่าไว้
    for (const source of databaseSources) {
      const sourceId = source.source_code
      const sourceName = source.source_name
      // Legacy fallback is intentionally limited to the two existing sources.
      const storageType = String(
        source.storage_type || (sourceId === 'CLOUD' ? 'ONEDRIVE' : sourceId === 'HQ-SHARE' ? 'NETWORK' : '')
      ).trim().toUpperCase()
      let folderPath = String(source.folder_path || '').trim()
      if (!folderPath && sourceId === 'CLOUD') {
        folderPath = String(process.env.ONEDRIVE_FOLDER || 'BACKUPSQL').trim()
      } else if (!folderPath && sourceId === 'HQ-SHARE') {
        folderPath = String(process.env.BACKUP_HQ_SHARE_PATH || source.location || '').trim()
      } else if (!folderPath && storageType === 'NETWORK') {
        folderPath = String(source.location || '').trim()
      }

      try {
        if (!['ONEDRIVE', 'NETWORK'].includes(storageType)) {
          throw new Error(`Source ${sourceId} has an invalid or missing storage_type. Configure it as ONEDRIVE or NETWORK.`)
        }
        if (!folderPath) {
          throw new Error(`Source ${sourceId} has no folder_path configured.`)
        }
        if (storageType === 'NETWORK' && !(/^(?:[A-Za-z]:\\|\\\\|\/)/.test(folderPath))) {
          throw new Error(`Source ${sourceId} must use a valid local or UNC path.`)
        }
        if (storageType === 'ONEDRIVE' && folderPath.includes('://')) {
          throw new Error(`Source ${sourceId} must use a OneDrive folder path, not a URL.`)
        }

        let files
        if (storageType === 'ONEDRIVE') {
          const onedriveUser = String(source.onedrive_user || (sourceId === 'CLOUD' ? process.env.ONEDRIVE_USER || '' : '')).trim()
          if (!onedriveUser) throw new Error(`Source ${sourceId} has no Microsoft 365 account configured.`)
          const oneDriveFiles = await getOneDriveBackupFiles(folderPath, onedriveUser)
          files = oneDriveFiles.map((file) => ({
            fileName: file.name,
            filePath: file.relativePath,
            extension: file.extension,
            sizeBytes: Number(file.size || 0),
            modifiedAt: file.modifiedAt,
            sourceId,
            sourceName,
          }))
        } else if (storageType === 'NETWORK') {
          const localResult = await scanAllBackupFiles([{
            id: sourceId,
            name: sourceName,
            path: folderPath,
            followSymbolicLinks: true,
          }])
          if (localResult.sources[0]?.status === 'UNAVAILABLE') {
            throw new Error(localResult.sources[0].message || 'Cannot access Network Share')
          }
          files = localResult.files.map((file) => ({ ...file, sourceId, sourceName }))
        } else {
          throw new Error(`Unsupported storage type: ${storageType}`)
        }

        allFiles.push(...files)
        const totalSizeBytes = files.reduce((sum, file) => sum + Number(file.sizeBytes || 0), 0)
        allSources.push({
          sourceId, sourceName, status: files.length ? 'FOUND' : 'EMPTY',
          fileCount: files.length, totalSizeBytes,
        })
      } catch (error) {
        console.error(`BACKUP SOURCE SCAN ERROR [${sourceId}]:`, error)
        allSources.push({
          sourceId, sourceName, status: 'UNAVAILABLE', fileCount: 0,
          totalSizeBytes: 0, errorMessage: error.message || 'Cannot access backup location',
        })
      }
    }

    // 6. รวมผลการสแกนทุกแหล่ง
    const scanResults = {
      checkedAt: new Date().toISOString(),
      files: allFiles,
      sources: allSources,

      fileCount: allFiles.length,

      totalSizeBytes: allFiles.reduce(
        (total, file) => (
          total + Number(file.sizeBytes || 0)
        ),
        0
      )
    }

    // 7. แปลงสถานะสำหรับบันทึกลง MySQL
    const resultStatuses = scanResults.sources.map(source => ({
      ...source,

      scanStatus:
        source.status === 'FOUND' || source.status === 'EMPTY'
          ? 'Success'
          : 'Failed'
    }))

    const successfulSources = resultStatuses.filter(
      source => source.scanStatus === 'Success'
    ).length

    const scanStatus =
      resultStatuses.length === 0
    ? 'Failed'
    : successfulSources === resultStatuses.length
      ? 'Success'
      : successfulSources === 0
        ? 'Failed'
        : 'Partial'

    // 8. บันทึกข้อมูลลง MySQL ด้วย Transaction
    const connection = await pool.connect()

    try {
      await connection.query('BEGIN')

      for (const sourceResult of resultStatuses) {
        const sourceDatabaseId = sourceIds.get(
          sourceResult.sourceId
        )

        // บันทึกผลการสแกนของแต่ละ Source
        const resultInsert = await connection.query(
  `INSERT INTO backup_scan_results
    (
      scan_id,
      source_id,
      scan_status,
      file_count,
      total_size_bytes,
      error_message
    )
   VALUES ($1, $2, $3, $4, $5, $6)
   RETURNING id`,
  [
            scanId,
            sourceDatabaseId,
            sourceResult.scanStatus,
            Number(sourceResult.fileCount || 0),
            Number(sourceResult.totalSizeBytes || 0),
            sourceResult.scanStatus === 'Failed'
              ? (
                  sourceResult.errorMessage ||
                  (
                    sourceResult.status === 'NOT_CONFIGURED'
                      ? 'Backup source is not configured'
                      : 'Cannot access backup location'
                  )
                )
              : null
          ]
        )

        // ค้นหาไฟล์ของ Source นี้
        const sourceFiles = scanResults.files.filter(
          file => file.sourceId === sourceResult.sourceId
        )

        // บันทึกรายละเอียดไฟล์
        if (sourceFiles.length) {
          const fileValues = sourceFiles.map(file => {
            let modifiedAt = null

            if (file.modifiedAt) {
  const parsedDate = new Date(file.modifiedAt)

  if (!Number.isNaN(parsedDate.getTime())) {
    const thailandDate = new Date(
      parsedDate.getTime() + 7 * 60 * 60 * 1000
    )

    modifiedAt = thailandDate
      .toISOString()
      .slice(0, 19)
      .replace('T', ' ')
  }
}
            return [
              resultInsert.rows[0].id,
              file.fileName,
              file.filePath,
              Number(file.sizeBytes || 0),
              modifiedAt
            ]
          })

          // PostgreSQL supports at most 65,535 bind parameters per query.
          // Insert in batches to safely handle large backup inventories.
          const batchSize = 5000

          for (let start = 0; start < fileValues.length; start += batchSize) {
            const batch = fileValues.slice(start, start + batchSize)
            const values = []
            const placeholders = batch.map((row, index) => {
              const offset = index * 5
              values.push(...row)

              return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4}, $${offset + 5})`
            })

            await connection.query(
              `INSERT INTO backup_files
                (
                  scan_result_id,
                  file_name,
                  file_path,
                  size_bytes,
                  modified_at
                )
               VALUES ${placeholders.join(', ')}`,
              values
            )
          }
        }

        console.log(
          `Saved ${sourceResult.sourceId}: ${sourceFiles.length} files`
        )
      }

      // 9. อัปเดตผลรวมของ Scan
      await connection.query(
        `UPDATE backup_scans
         SET
           scan_status = $1,
           completed_at = NOW(),
           total_files = $2,
           total_size_bytes = $3
         WHERE id = $4`,
        [
          scanStatus,
          scanResults.fileCount,
          scanResults.totalSizeBytes,
          scanId
        ]
      )

      await connection.query('COMMIT')

    } catch (error) {
      await connection.query('ROLLBACK')
      throw error

    } finally {
      connection.release()
    }

    let sizeMonitoringError = null
    let monitoringConnection

    try {
      monitoringConnection = await pool.connect()
      await monitoringConnection.query('BEGIN')
      await recordScanSizeChecks(monitoringConnection, scanId)
      await monitoringConnection.query('COMMIT')
    } catch (error) {
      sizeMonitoringError = error.message

      if (monitoringConnection) {
        try {
          await monitoringConnection.query('ROLLBACK')
        } catch (rollbackError) {
          console.error(
            'Unable to roll back Backup Size Monitoring checks:',
            rollbackError
          )
        }
      }

      console.error('BACKUP SIZE MONITORING ERROR:', error)
    } finally {
      if (monitoringConnection) {
        monitoringConnection.release()
      }
    }

    // 10. ส่งสรุปผลการสแกนไปยัง Microsoft Teams
    // การส่ง Teams แยกจากผลการสแกน หากส่งไม่สำเร็จจะไม่ทำให้ Scan ล้มเหลว
    let scanAlerts = []
    try {
      const alertResult = await pool.query(`
        SELECT
          a.group_key AS "groupKey",
          a.current_size_bytes AS "currentSizeBytes",
          a.change_previous_percent AS "changePreviousPercent",
          a.change_average_percent AS "changeAveragePercent",
          a.alert_reason AS "alertReason",
          s.source_name AS "sourceName"
        FROM backup_size_alerts a
        LEFT JOIN backup_sources s ON s.id = a.source_id
        WHERE a.scan_id = $1
        ORDER BY s.source_name, a.group_key
      `, [scanId])
      scanAlerts = alertResult.rows
    } catch (alertQueryError) {
      console.error('[Teams Notification] Could not load scan alerts:', alertQueryError.message)
    }

    await notifyTeamsWithoutBlocking({
      scanId,
      scanStatus,
      trigger: req.body?.trigger === 'scheduled' ? 'scheduled' : 'manual',
      checkedAt: scanResults.checkedAt,
      totalFiles: scanResults.fileCount,
      totalSizeBytes: scanResults.totalSizeBytes,
      sources: resultStatuses,
      alerts: scanAlerts,
      sizeMonitoringError,
    })

    // 11. ส่งผลลัพธ์กลับไปยัง Frontend
    console.log('====================================')
    console.log('BackupGuard scan completed!')
    console.log('Scan ID:', scanId)
    console.log('Status:', scanStatus)
    console.log('Total files:', scanResults.fileCount)
    console.log('Total size:', scanResults.totalSizeBytes)
    console.log('====================================')

    res.json({
      success: true,
      scanId,
      scanStatus,
      checkedAt: scanResults.checkedAt,
      totalFiles: scanResults.fileCount,
      totalSizeBytes: scanResults.totalSizeBytes,
      totalSizeGB: scanResults.totalSizeBytes / (1024 ** 3),
      sources: resultStatuses,
      sizeMonitoring: {
        success: sizeMonitoringError === null,
        ...(sizeMonitoringError
          ? { error: sizeMonitoringError }
          : {})
      }
    })

  } catch (error) {
    console.error('BACKUP SCAN ERROR:', error)

    // อัปเดตสถานะหากการสแกนไม่สำเร็จ
    if (scanId !== undefined) {
      try {
        await executeRows(
          `UPDATE backup_scans
           SET
             scan_status = 'Failed',
             completed_at = NOW(),
             error_message = ?
           WHERE id = ?`,
          [
            error.message || 'Backup scan could not be completed',
            scanId
          ]
        )
      } catch (updateError) {
        console.error(
          'Unable to mark backup scan as Failed:',
          updateError
        )
      }
    }

    res.status(500).json({
      success: false,
      message: 'Unable to complete and save backup scan',
      error: error.message
    })
  }
})

module.exports = router
