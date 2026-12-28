const crypto = require('crypto')

const INSUFFICIENT = 'Insufficient'
const NORMAL = 'Normal'
const WARNING = 'Warning'
const ALERT_THRESHOLD_PERCENT = 20n
const GROUP_KEY_MAX_LENGTH = 500
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000

const scanProcessing = new Map()
let historicalBackfillPromise = null

function normalizeFolder(filePath) {
  const normalizedPath = String(filePath || '').replace(/\\/g, '/')
  const lastSeparator = normalizedPath.lastIndexOf('/')

  return lastSeparator === -1
    ? ''
    : normalizedPath.slice(0, lastSeparator).replace(/\/+$/, '')
}

function normalizeBackupName(fileName) {
  const name = String(fileName || '')
  const extensionIndex = name.lastIndexOf('.')
  const hasExtension = extensionIndex > 0
  let baseName = hasExtension ? name.slice(0, extensionIndex) : name
  const extension = hasExtension ? name.slice(extensionIndex).toLowerCase() : ''

  const backupSuffix = extension === '.bak'
    ? baseName.match(
        /^(.+_backup)(?:_((?:19|20)\d{2}_(?:0[1-9]|1[0-2])_(?:0[1-9]|[12]\d|3[01])_(?:[01]\d|2[0-3])[0-5]\d[0-5]\d))?_(\d{7})$/i
      )
    : null

  if (!backupSuffix || !isValidBackupTimestamp(backupSuffix[2])) {
    return name
  }

  const normalizedBaseName = backupSuffix[1]
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

  return `${normalizedBaseName || 'backup'}${extension}`
}

function isValidBackupTimestamp(value) {
  if (!value) {
    return true
  }

  const [yearValue, monthValue, dayValue, timeValue] = value.split('_')
  const year = Number(yearValue)
  const month = Number(monthValue)
  const day = Number(dayValue)
  const date = new Date(Date.UTC(year, month - 1, day))

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    Number(timeValue.slice(0, 2)) <= 23 &&
    Number(timeValue.slice(2, 4)) <= 59 &&
    Number(timeValue.slice(4, 6)) <= 59
  )
}

function normalizeLegacyBackupName(fileName) {
  const name = String(fileName || '')
  const extensionIndex = name.lastIndexOf('.')
  const hasExtension = extensionIndex > 0
  let baseName = hasExtension ? name.slice(0, extensionIndex) : name
  const extension = hasExtension ? name.slice(extensionIndex).toLowerCase() : ''
  const yearFirstDate = '(?:19|20)\\d{2}[-_.]?\\d{2}[-_.]?\\d{2}'
  const dayFirstDate = '(?:0?[1-9]|[12]\\d|3[01])[-_.](?:0?[1-9]|1[0-2])[-_.](?:19|20)\\d{2}'
  const time = '(?:[01]\\d|2[0-3])[-_.:]?[0-5]\\d(?:[-_.:]?[0-5]\\d)?'

  baseName = baseName
    .replace(
      new RegExp(`(^|[^0-9])(${yearFirstDate})(?:[T _-]?${time})(?=$|[^0-9])`, 'gi'),
      '$1'
    )
    .replace(
      new RegExp(`(^|[^0-9])(${yearFirstDate}|${dayFirstDate})(?=$|[^0-9])`, 'gi'),
      '$1'
    )
    .replace(
      new RegExp(`(^|[^0-9])(${time})(?=$|[^0-9])`, 'gi'),
      '$1'
    )

  const normalizedBaseName = baseName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

  return `${normalizedBaseName || 'backup'}${extension}`
}

function buildGroupKeyFromName(filePath, normalizedName) {
  const folder = normalizeFolder(filePath)
  const fullKey = folder
    ? `${folder}/${normalizedName}`
    : normalizedName

  if (fullKey.length <= GROUP_KEY_MAX_LENGTH) {
    return fullKey
  }

  const digest = crypto
    .createHash('sha256')
    .update(fullKey)
    .digest('hex')

  return `${fullKey.slice(0, GROUP_KEY_MAX_LENGTH - digest.length - 1)}~${digest}`
}

function buildGroupKey(filePath, fileName) {
  return buildGroupKeyFromName(filePath, normalizeBackupName(fileName))
}

function buildLegacyGroupKey(filePath, fileName) {
  return buildGroupKeyFromName(
    filePath,
    normalizeLegacyBackupName(fileName)
  )
}

function parseBytes(value) {
  if (value === null || value === undefined) {
    return null
  }

  try {
    const bytes = BigInt(value)
    return bytes >= 0n ? bytes : null
  } catch {
    throw new Error(`Invalid backup file size: ${value}`)
  }
}

function getModifiedAtTime(file) {
  const value = file.modifiedAt ?? file.lastModifiedAt

  if (value === null || value === undefined || value === '') {
    return null
  }

  const timestamp = new Date(value).getTime()
  return Number.isNaN(timestamp) ? null : timestamp
}

function getFileId(file) {
  if (file.fileId === null || file.fileId === undefined) {
    return null
  }

  try {
    return BigInt(file.fileId)
  } catch {
    return null
  }
}

function isMoreRecentFile(candidate, current) {
  if (!current) {
    return true
  }

  const candidateTime = getModifiedAtTime(candidate)
  const currentTime = getModifiedAtTime(current)

  if (candidateTime !== currentTime) {
    if (candidateTime === null) return false
    if (currentTime === null) return true
    return candidateTime > currentTime
  }

  const candidateId = getFileId(candidate)
  const currentId = getFileId(current)

  if (candidateId !== null && currentId !== null && candidateId !== currentId) {
    return candidateId > currentId
  }

  if (candidateId !== null && currentId === null) return true
  if (candidateId === null && currentId !== null) return false

  const candidateName = String(candidate.fileName || '').toLowerCase()
  const currentName = String(current.fileName || '').toLowerCase()

  if (candidateName !== currentName) {
    return candidateName < currentName
  }

  const candidatePath = String(candidate.filePath || '').toLowerCase()
  const currentPath = String(current.filePath || '').toLowerCase()

  return candidatePath < currentPath
}

function addFileToGroupMap(sourceGroups, file) {
  const groupKey = buildGroupKey(file.filePath, file.fileName)
  const group = sourceGroups.get(groupKey)
  const candidate = {
    fileId: file.fileId,
    fileName: file.fileName,
    filePath: file.filePath,
    modifiedAt: file.modifiedAt ?? file.lastModifiedAt ?? null,
    sizeBytes: parseBytes(file.sizeBytes)
  }

  if (isMoreRecentFile(candidate, group)) {
    sourceGroups.set(groupKey, {
      ...candidate,
      groupKey,
      displayName: candidate.fileName
    })
  }
}

function addFileToGroups(groupsBySource, file) {
  const sourceId = String(file.sourceId)
  let sourceGroups = groupsBySource.get(sourceId)

  if (!sourceGroups) {
    sourceGroups = new Map()
    groupsBySource.set(sourceId, sourceGroups)
  }

  addFileToGroupMap(sourceGroups, file)
}

function aggregateFilesByGroup(files) {
  const groupsBySource = new Map()

  for (const file of files) {
    addFileToGroups(groupsBySource, file)
  }

  return groupsBySource
}

function roundDivision(numerator, denominator) {
  if (denominator <= 0n) {
    throw new Error('A positive denominator is required for size monitoring.')
  }

  const quotient = numerator / denominator
  const remainder = numerator % denominator

  return quotient + (remainder * 2n >= denominator ? 1n : 0n)
}

function formatScaledDecimal(scaledValue) {
  const negative = scaledValue < 0n
  const absoluteValue = negative ? -scaledValue : scaledValue
  const whole = absoluteValue / 100n
  const fraction = String(absoluteValue % 100n).padStart(2, '0')

  return `${negative ? '-' : ''}${whole}.${fraction}`
}

function formatAverageSize(sizeSum, sampleCount) {
  const scaledAverage = roundDivision(sizeSum * 100n, BigInt(sampleCount))
  return formatScaledDecimal(scaledAverage)
}

function evaluateComparison(currentSize, baselineSum, sampleCount = 1) {
  if (currentSize === null || baselineSum === null || sampleCount < 1) {
    return {
      status: INSUFFICIENT,
      changePct: null,
      isAbnormal: false
    }
  }

  const scaledDelta = currentSize * BigInt(sampleCount) - baselineSum

  if (baselineSum === 0n) {
    const isAbnormal = scaledDelta !== 0n

    return {
      status: isAbnormal ? WARNING : NORMAL,
      changePct: isAbnormal ? null : '0.00',
      isAbnormal
    }
  }

  const absoluteDelta = scaledDelta < 0n ? -scaledDelta : scaledDelta
  const isAbnormal =
    absoluteDelta * 100n > baselineSum * ALERT_THRESHOLD_PERCENT
  const signedScaledPercent = roundDivision(
    absoluteDelta * 10000n,
    baselineSum
  ) * (scaledDelta < 0n ? -1n : 1n)

  return {
    status: isAbnormal ? WARNING : NORMAL,
    changePct: formatScaledDecimal(signedScaledPercent),
    isAbnormal
  }
}

function getDateOffset(date, dayOffset) {
  const value = new Date(`${date}T00:00:00.000Z`)

  if (Number.isNaN(value.getTime())) {
    throw new Error(`Invalid scan date: ${date}`)
  }

  value.setTime(value.getTime() + dayOffset * DAY_IN_MILLISECONDS)
  return value.toISOString().slice(0, 10)
}

function getOrCreateDailyResult(dailyResults, sourceId, scanDate, scanResultId) {
  const normalizedSourceId = String(sourceId)
  let sourceDays = dailyResults.get(normalizedSourceId)

  if (!sourceDays) {
    sourceDays = new Map()
    dailyResults.set(normalizedSourceId, sourceDays)
  }

  let dailyResult = sourceDays.get(scanDate)

  if (!dailyResult) {
    dailyResult = {
      scanResultId: String(scanResultId),
      groups: new Map()
    }
    sourceDays.set(scanDate, dailyResult)
  }

  return dailyResult
}

function addDailyFile(dailyResult, file) {
  addFileToGroupMap(dailyResult.groups, file)
}

function getPreviousBaseline(dailyResults, sourceId, scanDate, groupKey) {
  const sourceDays = dailyResults.get(String(sourceId))
  if (!sourceDays) return null

  // Use the most recent earlier successful scan day for this source/group.
  // dailyResults is populated newest-first, so each date holds that day's latest scan.
  const previousDate = [...sourceDays.keys()]
    .filter((date) => {
      const group = sourceDays.get(date)?.groups.get(groupKey)
      return date < scanDate && group && group.sizeBytes !== null
    })
    .sort((a, b) => b.localeCompare(a))[0]
  if (!previousDate) return null

  const previousGroup = sourceDays.get(previousDate).groups.get(groupKey)
  return { sizeBytes: previousGroup.sizeBytes, scanDate: previousDate }
}

// Require at least three distinct successful scan days within the preceding seven calendar days.
const MIN_7_DAY_AVERAGE_SAMPLES = 3

function getAverageBaseline(dailyResults, sourceId, scanDate, groupKey) {
  const sourceDays = dailyResults.get(String(sourceId))
  if (!sourceDays) return { sizeSum: null, sampleCount: 0 }

  let sizeSum = 0n
  let sampleCount = 0

  // Use at most one successful scan per calendar day. Repeated scans on
  // the same day never increase the sample. Missing days are skipped.
  for (let daysAgo = 1; daysAgo <= 7; daysAgo += 1) {
    const date = getDateOffset(scanDate, -daysAgo)
    const dailyGroup = sourceDays.get(date)?.groups.get(groupKey)

    if (!dailyGroup || dailyGroup.sizeBytes === null) {
      continue
    }

    sizeSum += dailyGroup.sizeBytes
    sampleCount += 1
  }

  if (sampleCount < MIN_7_DAY_AVERAGE_SAMPLES) {
    return { sizeSum: null, sampleCount }
  }

  return { sizeSum, sampleCount }
}

function createAlertReason(previousComparison, averageComparison) {
  const reasons = []

  if (previousComparison.isAbnormal) {
    reasons.push(
      previousComparison.changePct === null
        ? 'Size changed from a zero-byte previous-day baseline'
        : `${previousComparison.changePct}% vs the previous day`
    )
  }

  if (averageComparison.isAbnormal) {
    reasons.push(
      averageComparison.changePct === null
        ? 'Size changed from a zero-byte 7-day average'
        : `${averageComparison.changePct}% vs the 7-day average`
    )
  }

  return reasons.join('; ')
}
async function recordScanSizeChecksOnce(connection, scanId, options = {}) {
  const currentResults = (
    await connection.query(
      `SELECT
         s.id AS "scanId",
         sr.id AS "scanResultId",
         sr.source_id AS "sourceId",
         TO_CHAR(s.started_at, 'YYYY-MM-DD') AS "scanDate"
       FROM backup_scans s
       INNER JOIN backup_scan_results sr
         ON sr.scan_id = s.id
       WHERE s.id = $1
         AND s.completed_at IS NOT NULL
         AND sr.scan_status = 'Success'
       ORDER BY sr.source_id, sr.id`,
      [scanId]
    )
  ).rows

  if (!currentResults.length) {
    return 0
  }

  const currentFiles = (
    await connection.query(
      `SELECT
         sr.source_id AS "sourceId",
         bf.id AS "fileId",
         bf.file_name AS "fileName",
         bf.file_path AS "filePath",
         bf.modified_at AS "modifiedAt",
         bf.size_bytes AS "sizeBytes"
       FROM backup_scan_results sr
       INNER JOIN backup_files bf
         ON bf.scan_result_id = sr.id
       WHERE sr.scan_id = $1
         AND sr.scan_status = 'Success'
       ORDER BY sr.source_id, bf.id`,
      [scanId]
    )
  ).rows

  const currentGroups = aggregateFilesByGroup(currentFiles)
  const sourceIds = [...new Set(currentResults.map((result) => result.sourceId))]
  const currentDate = currentResults[0].scanDate

  const historicalRows = (
    await connection.query(
      `SELECT
         sr.id AS "scanResultId",
         sr.source_id AS "sourceId",
         TO_CHAR(s.started_at, 'YYYY-MM-DD') AS "scanDate",
         bf.id AS "fileId",
         bf.file_name AS "fileName",
         bf.file_path AS "filePath",
         bf.modified_at AS "modifiedAt",
         bf.size_bytes AS "sizeBytes"
       FROM backup_scan_results sr
       INNER JOIN backup_scans s
         ON s.id = sr.scan_id
       LEFT JOIN backup_files bf
         ON bf.scan_result_id = sr.id
       WHERE sr.source_id = ANY($1)
         AND sr.scan_status = 'Success'
         AND s.completed_at IS NOT NULL
         AND s.id <> $2
         AND s.started_at < $3::date
       ORDER BY sr.source_id, s.started_at DESC, sr.id DESC, bf.id ASC`,
      [sourceIds, scanId, currentDate]
    )
  ).rows

  const dailyResults = new Map()

  for (const row of historicalRows) {
    const dailyResult = getOrCreateDailyResult(
      dailyResults,
      row.sourceId,
      row.scanDate,
      row.scanResultId
    )

    if (
      dailyResult.scanResultId === String(row.scanResultId) &&
      row.fileName !== null &&
      row.filePath !== null
    ) {
      addDailyFile(dailyResult, row)
    }
  }

  const currentResultBySource = new Map(
    currentResults.map((result) => [
      String(result.sourceId),
      result
    ])
  )

  const currentResultIds = currentResults.map(
    (result) => result.scanResultId
  )

  const existingChecks = (
    await connection.query(
      `SELECT
         scan_result_id AS "scanResultId",
         source_id AS "sourceId",
         group_key AS "groupKey",
         previous_status AS "previousStatus",
         average_status AS "averageStatus"
       FROM backup_size_checks
       WHERE scan_result_id = ANY($1)`,
      [currentResultIds]
    )
  ).rows


  const alertedGroups = new Set(
    (
      await connection.query(
        `SELECT
           source_id AS "sourceId",
           group_key AS "groupKey"
         FROM backup_size_alerts
         WHERE scan_id = $1`,
        [scanId]
      )
    ).rows.map((row) => `${row.sourceId}\u0000${row.groupKey}`)
  )

  const generatedAlerts = new Set()
  let insertedChecks = 0

  for (const [sourceId, groups] of currentGroups) {
    const scanResult = currentResultBySource.get(sourceId)

    if (!scanResult) {
      continue
    }


    for (const [groupKey, group] of groups) {
      const previousBaseline = getPreviousBaseline(
        dailyResults,
        sourceId,
        scanResult.scanDate,
        groupKey
      )
      const previousSize = previousBaseline?.sizeBytes ?? null

      const averageBaseline = getAverageBaseline(
        dailyResults,
        sourceId,
        scanResult.scanDate,
        groupKey
      )
      const averageSum = averageBaseline.sizeSum

      const previousComparison = evaluateComparison(
        group.sizeBytes,
        previousSize
      )

      const averageComparison = evaluateComparison(
        group.sizeBytes,
        averageSum,
        averageBaseline.sampleCount
      )

      const checkKey = `${scanResult.scanResultId}\u0000${groupKey}`
      const exactExistingCheck = existingChecks.find(
        (row) => `${row.scanResultId}\u0000${row.groupKey}` === checkKey
      )
      const legacyGroupKey = buildLegacyGroupKey(group.filePath, group.fileName)
      const legacyExistingCheck = exactExistingCheck
        ? null
        : existingChecks.find((row) =>
            String(row.scanResultId) === String(scanResult.scanResultId) &&
            String(row.sourceId) === String(scanResult.sourceId) &&
            row.groupKey === legacyGroupKey
          )
      const existingCheck = exactExistingCheck || legacyExistingCheck

      // Migrate a matching legacy key in place instead of inserting a second
      // check for the same scan/source/group. The NOT EXISTS guard avoids a
      // unique-key conflict if the new key has already been created.
      if (legacyExistingCheck && legacyGroupKey !== groupKey) {
        await connection.query(
          `UPDATE backup_size_checks
           SET group_key = $1
           WHERE scan_result_id = $2
             AND source_id = $3
             AND group_key = $4
             AND NOT EXISTS (
               SELECT 1
               FROM backup_size_checks existing
               WHERE existing.scan_result_id = $2
                 AND existing.source_id = $3
                 AND existing.group_key = $1
             )`,
          [groupKey, scanResult.scanResultId, scanResult.sourceId, legacyGroupKey]
        )
        legacyExistingCheck.groupKey = groupKey
      }

      if (!existingCheck) {
        await connection.query(
          `INSERT INTO backup_size_checks
            (
              scan_result_id,
              source_id,
              group_key,
              current_size_bytes,
              previous_size_bytes,
              average_7d_size_bytes,
              change_vs_previous_pct,
              change_vs_avg7_pct,
              previous_status,
              average_status,
              checked_at
            )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CURRENT_TIMESTAMP)`,
          [
            scanResult.scanResultId,
            scanResult.sourceId,
            groupKey,
            group.sizeBytes === null ? null : group.sizeBytes.toString(),
            previousSize === null ? null : previousSize.toString(),
            averageSum === null
              ? null
              : formatAverageSize(averageSum, averageBaseline.sampleCount),
            previousComparison.changePct,
            averageComparison.changePct,
            previousComparison.status,
            averageComparison.status
          ]
        )

        insertedChecks += 1
      } else if (
        existingCheck.previousStatus === INSUFFICIENT ||
        existingCheck.averageStatus === INSUFFICIENT
      ) {
        await connection.query(
          `UPDATE backup_size_checks
           SET current_size_bytes = $1,
               previous_size_bytes = $2,
               average_7d_size_bytes = $3,
               change_vs_previous_pct = $4,
               change_vs_avg7_pct = $5,
               previous_status = $6,
               average_status = $7,
               checked_at = CURRENT_TIMESTAMP
           WHERE scan_result_id = $8
             AND source_id = $9
             AND group_key = $10
             AND (previous_status = $11 OR average_status = $12)`,
          [
            group.sizeBytes === null ? null : group.sizeBytes.toString(),
            previousSize === null ? null : previousSize.toString(),
            averageSum === null
              ? null
              : formatAverageSize(averageSum, averageBaseline.sampleCount),
            previousComparison.changePct,
            averageComparison.changePct,
            previousComparison.status,
            averageComparison.status,
            scanResult.scanResultId,
            scanResult.sourceId,
            groupKey,
            INSUFFICIENT,
            INSUFFICIENT
          ]
        )
      }

      if (options.createAlerts === false) {
        continue
      }

      if (
        !previousComparison.isAbnormal &&
        !averageComparison.isAbnormal
      ) {
        continue
      }

      const alertKey = `${sourceId}\u0000${groupKey}`

      if (alertedGroups.has(alertKey) || generatedAlerts.has(alertKey)) {
        continue
      }

      await connection.query(
        `INSERT INTO backup_size_alerts
          (
            scan_id,
            source_id,
            group_key,
            current_size_bytes,
            previous_day_size_bytes,
            average_7d_size_bytes,
            change_previous_percent,
            change_average_percent,
            alert_reason
          )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          scanId,
          scanResult.sourceId,
          groupKey,
          group.sizeBytes === null ? null : group.sizeBytes.toString(),
          previousSize === null ? null : previousSize.toString(),
          averageSum === null
            ? null
            : formatAverageSize(averageSum, averageBaseline.sampleCount),
          previousComparison.changePct,
          averageComparison.changePct,
          createAlertReason(previousComparison, averageComparison)
        ]
      )

      generatedAlerts.add(alertKey)
      alertedGroups.add(alertKey)
    }
  }

  return insertedChecks
}
function recordScanSizeChecks(connection, scanId, options = {}) {
  const key = String(scanId)
  const existingProcessing = scanProcessing.get(key)

  if (existingProcessing) {
    return existingProcessing
  }

  const processing = recordScanSizeChecksOnce(connection, scanId, options)
    .finally(() => scanProcessing.delete(key))

  scanProcessing.set(key, processing)
  return processing
}

async function ensureHistoricalSizeChecks(pool) {
  if (historicalBackfillPromise) {
    return historicalBackfillPromise
  }

  historicalBackfillPromise = (async () => {
    const connection = await pool.connect()

    try {
      await connection.query('BEGIN')

      const scans = (
        await connection.query(
          `SELECT DISTINCT s.id AS "scanId"
           FROM backup_scans s
           INNER JOIN backup_scan_results sr
             ON sr.scan_id = s.id
           INNER JOIN backup_files bf
             ON bf.scan_result_id = sr.id
           LEFT JOIN backup_size_checks checks
             ON checks.scan_result_id = sr.id
           WHERE s.completed_at IS NOT NULL
             AND sr.scan_status = 'Success'
             AND (
               checks.id IS NULL
               OR checks.previous_status = 'Insufficient'
               OR checks.average_status = 'Insufficient'
             )
           ORDER BY s.id ASC`
        )
      ).rows

      let generatedChecks = 0

      for (const scan of scans) {
        generatedChecks += await recordScanSizeChecks(
          connection,
          scan.scanId,
          { createAlerts: false }
        )
      }

      await connection.query('COMMIT')
      return generatedChecks
    } catch (error) {
      await connection.query('ROLLBACK')
      throw error
    } finally {
      connection.release()
    }
  })()

  try {
    return await historicalBackfillPromise
  } finally {
    historicalBackfillPromise = null
  }
}

module.exports = {
  aggregateFilesByGroup,
  buildGroupKey,
  buildLegacyGroupKey,
  ensureHistoricalSizeChecks,
  evaluateComparison,
  formatAverageSize,
  isMoreRecentFile,
  recordScanSizeChecks
}