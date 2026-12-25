const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const http = require('node:http')

const pool = require('../config/database')
const backupRoutes = require('../routes/backupRoutes')

function request(server, path) {
  const { port } = server.address()

  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path }, (response) => {
      let body = ''

      response.setEncoding('utf8')
      response.on('data', (chunk) => {
        body += chunk
      })
      response.on('end', () => {
        resolve({
          status: response.statusCode,
          body: JSON.parse(body)
        })
      })
    }).on('error', reject)
  })
}

test('GET /api/backup/reports separates scan, source, and verified group monitoring data read-only', async () => {
  const originalExecute = pool.query
  const originalGetConnection = pool.getConnection
  const queryLog = []

  let scanSummaryRow = {
    totalScans: 2,
    successCount: 0,
    partialCount: 1,
    failedCount: 1,
    runningCount: 0
  }
  let resultSummaryRow = {
    totalSourceResults: 2,
    totalFilesDiscovered: 2,
    totalSizeBytes: 3000,
    successCount: 1,
    failedCount: 1,
    runningCount: 0
  }
  let sizeCheckSummaryRow = {
    totalGroups: 2,
    warningGroups: 1,
    insufficientGroups: 0,
    normalGroups: 1
  }
  const sourceOptions = [
    { sourceId: 'CLOUD', sourceName: 'Cloud Backup' },
    { sourceId: 'INET', sourceName: 'INET Server' }
  ]
  let reportRows = [
    {
      scanResultId: 501,
      scanId: 12,
      // 18:30 UTC on Dec 10 is 01:30 Dec 11 in Asia/Bangkok (UTC+7)
      startedAt: new Date('2026-12-10T18:30:00.000Z'),
      endedAt: new Date('2026-12-10T18:31:00.000Z'),
      durationSeconds: 60,
      overallStatus: 'Partial',
      sourceResultStatus: 'Success',
      totalFiles: 2,
      totalSizeBytes: 3000,
      errorMessage: null,
      sourceDatabaseId: 4,
      sourceId: 'CLOUD',
      source: 'Cloud Backup',
      sourceIsActive: 1
    },
    {
      scanResultId: 502,
      scanId: 11,
      startedAt: new Date('2026-12-09T10:00:00.000Z'),
      endedAt: new Date('2026-12-09T10:00:20.000Z'),
      durationSeconds: 20,
      overallStatus: 'Failed',
      sourceResultStatus: 'Failed',
      totalFiles: 0,
      totalSizeBytes: 0,
      errorMessage: 'Backup source is not configured',
      sourceDatabaseId: 1,
      sourceId: 'INET',
      source: 'INET Server',
      sourceIsActive: 1
    }
  ]
  let fileRows = [
    {
      scanResultId: 501,
      fileName: 'PurchaseYL_backup_2026_12_11_015000_1234567.bak',
      filePath: 'BACKUPSQL/daily/PurchaseYL_backup_2026_12_11_015000_1234567.bak'
    },
    {
      scanResultId: 501,
      fileName: 'Master.sql',
      filePath: 'BACKUPSQL/daily/Master.sql'
    }
  ]
  let checkRows = [
    {
      scanResultId: 501,
      sourceId: 4,
      groupKey: 'BACKUPSQL/daily/purchaseyl_backup.bak',
      previousStatus: 'Normal',
      averageStatus: 'Normal'
    },
    {
      scanResultId: 501,
      sourceId: 4,
      groupKey: 'BACKUPSQL/daily/Master.sql',
      previousStatus: 'Warning',
      averageStatus: 'Normal'
    },
    // Duplicate groupKey in same scan_result_id must be ignored
    {
      scanResultId: 501,
      sourceId: 4,
      groupKey: 'BACKUPSQL/daily/Master.sql',
      previousStatus: 'Warning',
      averageStatus: 'Warning'
    },
    // Mismatched sourceId must be ignored
    {
      scanResultId: 501,
      sourceId: 1,
      groupKey: 'BACKUPSQL/daily/Master.sql',
      previousStatus: 'Insufficient',
      averageStatus: 'Insufficient'
    },
    // Unmatched groupKey not present in backup_files of scanResultId 501 must be ignored
    {
      scanResultId: 501,
      sourceId: 4,
      groupKey: 'BACKUPSQL/other/Unknown.sql',
      previousStatus: 'Warning',
      averageStatus: 'Warning'
    }
  ]
  let alertRows = [
    {
      scanId: 12,
      sourceId: 4,
      groupKey: 'BACKUPSQL/daily/Master.sql'
    },
    // Unmatched alert groupKey must be ignored
    {
      scanId: 12,
      sourceId: 4,
      groupKey: 'BACKUPSQL/other/Unknown.sql'
    }
  ]

  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.getConnection = async () => {
    throw new Error('Reports API must remain strictly read-only')
  }

  pool.query = async (sql, params) => {
    const placeholderCount = (sql.match(/\$\d+/g) || []).length
    assert.equal(params ? params.length : 0, placeholderCount)

    // Normalize PostgreSQL SQL so the mock is independent of quoted aliases,
    // placeholder numbering, and line breaks/indentation.
    const normalizedSql = sql
      .replace(/"/g, '')
      .replace(/\$\d+/g, '?')
      .replace(/\s+/g, ' ')
      .trim()

    queryLog.push({ sql: normalizedSql, params })

    if (normalizedSql.includes('AS partialCount')) {
      return { rows: [scanSummaryRow] }
    }

    if (normalizedSql.includes('AS totalSourceResults')) {
      return { rows: [resultSummaryRow] }
    }

    if (normalizedSql.includes('FROM backup_size_checks checks') && normalizedSql.includes('AS totalGroups')) {
      return { rows: [sizeCheckSummaryRow] }
    }

    if (normalizedSql.includes('SELECT') && normalizedSql.includes('FROM backup_sources') && !normalizedSql.includes('backup_scan_results')) {
      return { rows: sourceOptions }
    }

    if (normalizedSql.includes('FROM backup_scan_results sr') && normalizedSql.includes('LIMIT ? OFFSET ?')) {
      return { rows: reportRows }
    }

    if (normalizedSql.includes('FROM backup_files bf') && normalizedSql.includes('IN (')) {
      return { rows: fileRows }
    }

    if (normalizedSql.includes('FROM backup_size_checks checks') && normalizedSql.includes('IN (')) {
      return { rows: checkRows }
    }

    if (normalizedSql.includes('FROM backup_size_alerts alerts')) {
      return { rows: alertRows }
    }

    throw new Error(`Unexpected reports query: ${sql}`)
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const response = await request(server, '/api/backup/reports')

    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
    assert.equal(response.body.total, 2)
    assert.deepEqual(response.body.summary, {
      totalScans: 2,
      totalSourceResults: 2,
      totalFilesDiscovered: 2,
      totalSizeBytes: 3000,
      scanStatusCounts: {
        success: 0,
        partial: 1,
        failed: 1,
        running: 0
      },
      sourceResultCounts: {
        success: 1,
        failed: 1,
        running: 0
      },
      sizeMonitoring: {
        hasData: true,
        totalGroups: 2,
        normalGroups: 1,
        warningGroups: 1,
        insufficientGroups: 0
      }
    })
    assert.deepEqual(response.body.sourceOptions, sourceOptions)
    assert.equal(response.body.data.length, 2)

    const [cloudReport, inetReport] = response.body.data
    assert.equal(cloudReport.id, 'BG-20261211-012-CLOUD')
    assert.equal(cloudReport.overallStatus, 'Partial')
    assert.equal(cloudReport.sourceResultStatus, 'Success')
    assert.equal(cloudReport.sourceStatus, 'FOUND')
    assert.equal(cloudReport.totalFiles, 2)
    assert.equal(cloudReport.totalSizeBytes, 3000)
    assert.deepEqual(cloudReport.sizeMonitoring, {
      hasData: true,
      totalGroups: 2,
      normalGroups: 1,
      warningGroups: 1,
      insufficientGroups: 0,
      alertCount: 1
    })

    assert.equal(inetReport.id, 'BG-20261209-011-INET')
    assert.equal(inetReport.overallStatus, 'Failed')
    assert.equal(inetReport.sourceResultStatus, 'Failed')
    assert.equal(inetReport.sourceStatus, 'NOT_CONFIGURED')
    assert.deepEqual(inetReport.sizeMonitoring, {
      hasData: false,
      totalGroups: null,
      normalGroups: null,
      warningGroups: null,
      insufficientGroups: null,
      alertCount: null
    })

    assert.ok(queryLog.length > 0)
    assert.ok(queryLog.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))

    // Empty database returns null metrics instead of fabricated zeros
    queryLog.length = 0
    scanSummaryRow = {
      totalScans: 0,
      successCount: 0,
      partialCount: 0,
      failedCount: 0,
      runningCount: 0
    }
    resultSummaryRow = {
      totalSourceResults: 0,
      totalFilesDiscovered: 0,
      totalSizeBytes: 0,
      successCount: 0,
      failedCount: 0,
      runningCount: 0
    }
    sizeCheckSummaryRow = {
      totalGroups: 0,
      warningGroups: 0,
      insufficientGroups: 0,
      normalGroups: 0
    }
    reportRows = []

    const emptyResponse = await request(server, '/api/backup/reports')
    assert.equal(emptyResponse.status, 200)
    assert.equal(emptyResponse.body.summary.totalFilesDiscovered, null)
    assert.equal(emptyResponse.body.summary.totalSizeBytes, null)
    assert.deepEqual(emptyResponse.body.summary.sizeMonitoring, {
      hasData: false,
      totalGroups: null,
      normalGroups: null,
      warningGroups: null,
      insufficientGroups: null,
      alertCount: null
    })
    assert.deepEqual(emptyResponse.body.data, [])
  } finally {
    pool.query = originalExecute
    pool.getConnection = originalGetConnection

    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  }
})

test('GET /api/backup/reports/:id returns detail files, statuses, and rejects invalid IDs', async () => {
  const originalExecute = pool.query
  const originalGetConnection = pool.getConnection
  const queryLog = []

  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.getConnection = async () => {
    throw new Error('Report details API must remain strictly read-only')
  }

  pool.query = async (sql, params) => {
    const placeholderCount = (sql.match(/\$\d+/g) || []).length
    assert.equal(params ? params.length : 0, placeholderCount)

    // Normalize PostgreSQL SQL so the mock is independent of quoted aliases,
    // placeholder numbering, and line breaks/indentation.
    const normalizedSql = sql
      .replace(/"/g, '')
      .replace(/\$\d+/g, '?')
      .replace(/\s+/g, ' ')
      .trim()

    queryLog.push({ sql: normalizedSql, params })

    if (normalizedSql.includes('WHERE sr.id = ?')) {
      if (params[0] === 999) {
        return { rows: [] }
      }

      return { rows: [{
        scanResultId: 501,
        scanId: 12,
        startedAt: new Date('2026-12-10T18:30:00.000Z'),
        endedAt: new Date('2026-12-10T18:31:00.000Z'),
        durationSeconds: 60,
        overallStatus: 'Partial',
        sourceResultStatus: 'Success',
        totalFiles: 1,
        totalSizeBytes: 2048,
        errorMessage: '',
        sourceDatabaseId: 4,
        sourceId: 'CLOUD',
        source: 'Cloud Backup',
        sourceIsActive: 1
      }] }
    }

    if (normalizedSql.includes('FROM backup_files bf') && normalizedSql.includes('IN (')) {
      return { rows: [{
        scanResultId: 501,
        fileName: 'Master.sql',
        filePath: 'BACKUPSQL/daily/Master.sql'
      }] }
    }

    if (normalizedSql.includes('FROM backup_size_checks checks')) {
      return { rows: [{
        scanResultId: 501,
        sourceId: 4,
        groupKey: 'BACKUPSQL/daily/Master.sql',
        previousStatus: 'Insufficient',
        averageStatus: 'Insufficient'
      }] }
    }

    if (normalizedSql.includes('FROM backup_size_alerts alerts')) {
      return { rows: [] }
    }

    if (normalizedSql.includes('FROM backup_files') && normalizedSql.includes('WHERE scan_result_id = ?')) {
      return { rows: [{
        id: 77,
        fileName: 'Master.sql',
        sizeBytes: 2048,
        modifiedAt: new Date('2026-12-10T18:00:00.000Z')
      }] }
    }

    throw new Error(`Unexpected report detail query: ${sql}`)
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const invalidResponse = await request(server, '/api/backup/reports/abc')
    assert.equal(invalidResponse.status, 400)
    assert.equal(queryLog.length, 0)

    const notFoundResponse = await request(server, '/api/backup/reports/999')
    assert.equal(notFoundResponse.status, 404)

    const detailResponse = await request(server, '/api/backup/reports/501')
    assert.equal(detailResponse.status, 200)
    assert.equal(detailResponse.body.success, true)
    assert.equal(detailResponse.body.data.id, 'BG-20261211-012-CLOUD')
    assert.equal(detailResponse.body.data.overallStatus, 'Partial')
    assert.equal(detailResponse.body.data.sourceResultStatus, 'Success')
    assert.equal(detailResponse.body.data.sourceStatus, 'FOUND')
    assert.equal(detailResponse.body.data.totalFiles, 1)
    assert.equal(detailResponse.body.data.totalSizeBytes, 2048)
    assert.deepEqual(detailResponse.body.data.sizeMonitoring, {
      hasData: true,
      totalGroups: 1,
      normalGroups: 0,
      warningGroups: 0,
      insufficientGroups: 1,
      alertCount: 0
    })
    assert.deepEqual(detailResponse.body.data.files, [{
      id: 77,
      fileName: 'Master.sql',
      sizeBytes: 2048,
      modifiedAt: '2026-12-10T18:00:00.000Z'
    }])
    assert.ok(queryLog.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))
  } finally {
    pool.query = originalExecute
    pool.getConnection = originalGetConnection

    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  }
})
