const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const http = require('node:http')

const pool = require('../config/database')
const backupSizeMonitoring = require('../services/backupSizeMonitoring')
let ensureHistoricalSizeChecksCalls = 0
const originalEnsureHistoricalSizeChecks =
  backupSizeMonitoring.ensureHistoricalSizeChecks
backupSizeMonitoring.ensureHistoricalSizeChecks = async () => {
  ensureHistoricalSizeChecksCalls += 1
}
const backupRoutes = require('../routes/backupRoutes')
backupSizeMonitoring.ensureHistoricalSizeChecks =
  originalEnsureHistoricalSizeChecks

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

test('size monitoring GET resolves Cloud Backup legacy keys and remains read-only', async () => {
  const checks = [
    {
      id: 1,
      scanResultId: 900,
      sourceId: 4,
      sourceCode: 'CLOUD',
      sourceName: 'Cloud Backup',
      groupKey: 'C:/backups/daily/purchaseyl_backup_9579502.bak',
      currentSizeBytes: '2000',
      previousSizeBytes: '1000',
      average7dSizeBytes: '1000',
      changeVsPreviousPct: '100.00',
      changeVsAvg7Pct: '100.00',
      previousStatus: 'Warning',
      averageStatus: 'Warning',
      checkedAt: new Date('2026-12-11T00:00:00.000Z'),
      scanId: 100,
      scannedAt: new Date('2026-12-11T00:00:00.000Z')
    },
    {
      id: 2,
      scanResultId: 901,
      sourceId: 1,
      sourceCode: 'local',
      sourceName: 'Local Backup',
      groupKey: 'C:/backups/daily/database_backup_0000999.bak',
      currentSizeBytes: '2000',
      previousSizeBytes: '1000',
      average7dSizeBytes: '1000',
      changeVsPreviousPct: '100.00',
      changeVsAvg7Pct: '100.00',
      previousStatus: 'Warning',
      averageStatus: 'Warning',
      checkedAt: new Date('2026-12-10T00:00:00.000Z'),
      scanId: 99,
      scannedAt: new Date('2026-12-10T00:00:00.000Z')
    },
    {
      id: 3,
      scanResultId: 902,
      sourceId: 2,
      sourceCode: 'cloud',
      sourceName: 'Cloud Backup',
      groupKey: 'C:/backups/daily/database_backup.bak',
      currentSizeBytes: '2000',
      previousSizeBytes: '1000',
      average7dSizeBytes: '1000',
      changeVsPreviousPct: '100.00',
      changeVsAvg7Pct: '100.00',
      previousStatus: 'Warning',
      averageStatus: 'Warning',
      checkedAt: new Date('2026-12-09T00:00:00.000Z'),
      scanId: 98,
      scannedAt: new Date('2026-12-09T00:00:00.000Z')
    }
  ]
  const fileRows = [
    {
      scanResultId: 900,
      sourceId: 4,
      scanId: 100,
      fileId: 100,
      fileName: 'PurchaseYL_backup_2026_12_03_015234_9579502.bak',
      filePath: 'C:\\backups\\daily\\PurchaseYL_backup_2026_12_03_015234_9579502.bak',
      lastModifiedAt: new Date('2026-12-02T11:54:28.000Z'),
      modifiedAt: new Date('2026-12-02T11:54:28.000Z')
    },
    {
      scanResultId: 900,
      sourceId: 4,
      scanId: 100,
      fileId: 101,
      fileName: 'PurchaseYL_backup_2026_11_30_015342_1375031.bak',
      filePath: 'C:\\backups\\daily\\PurchaseYL_backup_2026_11_30_015342_1375031.bak',
      lastModifiedAt: new Date('2026-12-02T12:00:00.000Z'),
      modifiedAt: new Date('2026-12-02T12:00:00.000Z')
    },
    {
      scanResultId: 901,
      sourceId: 1,
      scanId: 99,
      fileId: 102,
      fileName: 'database_backup_2026_12_10_120000_0000999.bak',
      filePath: 'C:\\backups\\daily\\database_backup_2026_12_10_120000_0000999.bak',
      lastModifiedAt: null,
      modifiedAt: null
    },
    {
      scanResultId: 902,
      sourceId: 2,
      scanId: 98,
      fileId: 103,
      fileName: 'database_backup_2026_12_09_100000_0000999.bak',
      filePath: 'C:\\backups\\daily\\database_backup_2026_12_09_100000_0000999.bak',
      lastModifiedAt: new Date('2026-12-09T10:00:00.000Z'),
      modifiedAt: new Date('2026-12-09T10:00:00.000Z')
    }
  ]
  const alerts = [
    {
      id: 1,
      scanId: 100,
      sourceId: 4,
      sourceCode: 'CLOUD',
      sourceName: 'Cloud Backup',
      groupKey: 'C:/backups/daily/purchaseyl_backup.bak',
      currentSizeBytes: '2000',
      previousSizeBytes: '1000',
      average7dSizeBytes: '1000',
      changeVsPreviousPct: '100.00',
      changeVsAvg7Pct: '100.00',
      alertReason: 'Backup size increased',
      createdAt: new Date('2026-12-11T00:00:00.000Z'),
      scannedAt: new Date('2026-12-11T00:00:00.000Z')
    }
  ]
  const scanOptions = [
    {
      scanId: 100,
      scannedAt: new Date('2026-12-11T00:00:00.000Z'),
      scanDate: '2026-12-11',
      overallStatus: 'Partial',
      scanResultId: 900,
      sourceId: 4,
      sourceCode: 'CLOUD',
      sourceName: 'Cloud Backup',
      resultStatus: 'Success',
      groupCount: 1
    },
    {
      scanId: 99,
      scannedAt: new Date('2026-12-10T00:00:00.000Z'),
      scanDate: '2026-12-10',
      overallStatus: 'Partial',
      scanResultId: 901,
      sourceId: 1,
      sourceCode: 'local',
      sourceName: 'Local Backup',
      resultStatus: 'Warning',
      groupCount: 1
    },
    {
      scanId: 98,
      scannedAt: new Date('2026-12-09T00:00:00.000Z'),
      scanDate: '2026-12-09',
      overallStatus: 'Partial',
      scanResultId: 902,
      sourceId: 2,
      sourceCode: 'cloud',
      sourceName: 'Cloud Backup',
      resultStatus: 'Success',
      groupCount: 1
    }
  ]
  const originalExecute = pool.query
  const originalGetConnection = pool.getConnection
  const queryLog = []
  let checksToReturn = checks
  let connectionCalls = 0
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute() {
      return { rows: [] }
    }
  }
  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.getConnection = async () => {
    connectionCalls += 1
    return connection
  }
  pool.query = async (sql, params) => {
    const placeholderCount = (sql.match(/\$\d+/g) || []).length
    assert.equal(params ? params.length : 0, placeholderCount)
    queryLog.push({ sql: sql.replace(/\$\d+/g, '?'), params })

    if (sql.includes('FROM backup_scans scans')) {
      return { rows: scanOptions }
    }

    if (sql.includes('SELECT COUNT(*) AS "totalChecks"')) {
      return { rows: [{ totalChecks: 1307 }] }
    }

    if (sql.includes('COUNT(*) AS total FROM backup_size_alerts')) {
      return { rows: [{ total: alerts.length }] }
    }

    if (sql.includes('FROM backup_size_alerts alerts')) {
      return { rows: alerts }
    }

    if (sql.includes('COUNT(*) AS total,') && sql.includes('FROM backup_size_checks checks')) {
      return { rows: [{
        total: checksToReturn.length,
        warningCount: checksToReturn.length,
        insufficientCount: 0,
        normalCount: 0
      }] }
    }

    if (sql.includes('FROM backup_size_checks checks')) {
      return { rows: checksToReturn }
    }

    if (
      sql.includes('FROM backup_files bf') ||
      sql.includes('FROM backup_scan_results results')
    ) {
      return { rows: fileRows }
    }

    throw new Error(`Unexpected query: ${sql}`)
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const response = await request(
      server,
      '/api/backup/size-monitoring/checks?limit=10&offset=0'
    )

    assert.equal(ensureHistoricalSizeChecksCalls, 0)
    assert.equal(response.status, 200)
    assert.deepEqual(
      Object.keys(response.body).sort(),
      [
        'success',
        'total',
        'totalChecks',
        'summary',
        'latestScan',
        'scanOptions',
        'sourceOptions',
        'data'
      ].sort()
    )
    assert.equal(response.body.success, true)
    assert.equal(response.body.total, checks.length)
    assert.equal(response.body.totalChecks, 1307)
    assert.equal(response.body.latestScan.scanId, 100)
    assert.equal(response.body.latestScan.groupCount, 1)
    assert.equal(response.body.scanOptions.length, 3)
    assert.deepEqual(response.body.sourceOptions, [
      { sourceCode: 'CLOUD', sourceName: 'Cloud Backup' },
      { sourceCode: 'local', sourceName: 'Local Backup' },
      { sourceCode: 'cloud', sourceName: 'Cloud Backup' }
    ])
    assert.deepEqual(response.body.summary, {
      warnings: checks.length,
      insufficient: 0,
      normal: 0
    })
    assert.equal(response.body.data.length, checks.length)
    assert.equal(
      response.body.data[0].lastModifiedAt,
      '2026-12-02T11:54:28.000Z'
    )
    assert.notEqual(response.body.data[0].displayName, null)
    assert.equal(
      response.body.data[0].displayName,
      'PurchaseYL_backup_2026_12_03_015234_9579502.bak'
    )
    assert.equal(response.body.data[1].lastModifiedAt, null)
    assert.equal(
      response.body.data[1].displayName,
      'database_backup_2026_12_10_120000_0000999.bak'
    )
    assert.equal(
      response.body.data[2].lastModifiedAt,
      '2026-12-09T10:00:00.000Z'
    )
    assert.deepEqual(
      Object.keys(response.body.data[0]).sort(),
      [
        'id',
        'scanResultId',
        'sourceId',
        'sourceCode',
        'sourceName',
        'groupKey',
        'currentSizeBytes',
        'previousSizeBytes',
        'average7dSizeBytes',
'averageSampleDays',
'changeVsPreviousPct',
'changeVsAvg7Pct',
        'previousStatus',
        'averageStatus',
        'checkedAt',
        'scanId',
        'scannedAt',
        'lastModifiedAt',
        'displayName'
      ].sort()
    )

    const fileQuery = queryLog.find(({ sql }) =>
      sql.includes('FROM backup_files bf')
    )
    const unfilteredSummaryQuery = queryLog.find(({ sql }) =>
      sql.includes('COUNT(*) AS total,')
    )
    const checksRowsQuery = queryLog.find(({ sql }) =>
      sql.includes('checks.group_key AS "groupKey"')
    )
    assert.ok(unfilteredSummaryQuery)
    assert.deepEqual(unfilteredSummaryQuery.params, [])
    assert.ok(checksRowsQuery)
    assert.match(
      checksRowsQuery.sql,
      /ORDER BY scans\.started_at DESC, checks\.id DESC/
    )
    assert.match(checksRowsQuery.sql, /LIMIT \? OFFSET \?/)
    assert.deepEqual(checksRowsQuery.params, [10, 0])
    assert.ok(fileQuery)
    const placeholderList = fileQuery.sql.match(
      /bf\.scan_result_id IN \(([^)]+)\)/
    )?.[1]
    assert.ok(placeholderList)
    assert.deepEqual(
      placeholderList.split(',').map((placeholder) => placeholder.trim()),
      ['?', '?', '?']
    )
    assert.deepEqual(fileQuery.params, [900, 901, 902])
    assert.equal(fileQuery.params.length, placeholderList.match(/\?/g).length)
    assert.match(fileQuery.sql, /results\.id = bf\.scan_result_id/)
    assert.doesNotMatch(fileQuery.sql, /MAX\(bf\.modified_at\)/)

    const checksQueries = [...queryLog]
    assert.ok(checksQueries.length > 0)
    assert.ok(checksQueries.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))

    queryLog.length = 0
    const latestResponse = await request(
      server,
      '/api/backup/size-monitoring/checks?scanId=latest&limit=10&offset=0'
    )
    assert.equal(latestResponse.status, 200)
    assert.equal(latestResponse.body.latestScan.scanId, 100)
    const latestChecksQuery = queryLog.find(({ sql }) =>
      sql.includes('checks.group_key AS "groupKey"')
    )
    const latestSummaryQuery = queryLog.find(({ sql }) =>
      sql.includes('COUNT(*) AS total,')
    )
    assert.ok(latestSummaryQuery)
    assert.match(latestSummaryQuery.sql, /WHERE scans\.id = \?/)
    assert.deepEqual(latestSummaryQuery.params, [100])
    assert.match(latestChecksQuery.sql, /WHERE scans\.id = \?/)
    assert.deepEqual(latestChecksQuery.params, [100, 10, 0])

    queryLog.length = 0
    const filteredResponse = await request(
      server,
      '/api/backup/size-monitoring/checks?scanId=99&date=2026-12-10&sourceCode=local&search=database&limit=10&offset=0'
    )
    assert.equal(filteredResponse.status, 200)
    const filteredChecksQuery = queryLog.find(({ sql }) =>
      sql.includes('checks.group_key AS "groupKey"')
    )
    const filteredSummaryQuery = queryLog.find(({ sql }) =>
      sql.includes('COUNT(*) AS total,')
    )
    assert.match(filteredSummaryQuery.sql, /scans\.id = \?/)
    assert.match(filteredSummaryQuery.sql, /DATE\(scans\.started_at\) = \?/)
    assert.match(filteredSummaryQuery.sql, /sources\.source_code = \?/)
    assert.match(filteredSummaryQuery.sql, /search_files\.file_name/)
    assert.deepEqual(filteredSummaryQuery.params, [
      99,
      '2026-12-10',
      'local',
      'database',
      'database',
      'database'
    ])
    assert.match(filteredChecksQuery.sql, /scans\.id = \?/)
    assert.match(filteredChecksQuery.sql, /DATE\(scans\.started_at\) = \?/)
    assert.match(filteredChecksQuery.sql, /sources\.source_code = \?/)
    assert.match(filteredChecksQuery.sql, /search_files\.file_name/)
    assert.deepEqual(filteredChecksQuery.params, [
      99,
      '2026-12-10',
      'local',
      'database',
      'database',
      'database',
      10,
      0
    ])

    queryLog.length = 0
    const invalidFilterResponse = await request(
      server,
      '/api/backup/size-monitoring/checks?scanId=invalid'
    )
    assert.equal(invalidFilterResponse.status, 400)
    assert.equal(queryLog.length, 0)

    queryLog.length = 0
    const alertsResponse = await request(
      server,
      '/api/backup/size-monitoring/alerts?limit=10&offset=0'
    )

    assert.equal(ensureHistoricalSizeChecksCalls, 0)
    assert.equal(alertsResponse.status, 200)
    assert.deepEqual(
      Object.keys(alertsResponse.body).sort(),
      ['success', 'total', 'data'].sort()
    )
    assert.equal(alertsResponse.body.success, true)
    assert.equal(alertsResponse.body.total, alerts.length)
    assert.deepEqual(alertsResponse.body.data, alerts.map((alert) => ({
      ...alert,
      displayName:       'PurchaseYL_backup_2026_11_30_015342_1375031.bak',
      createdAt: alert.createdAt.toISOString(),
      scannedAt: alert.scannedAt.toISOString()
    })))

    assert.ok(queryLog.length > 0)
    assert.ok(queryLog.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))
    assert.equal(connectionCalls, 0)
    assert.equal(queryLog.length, 3)
    const alertRowsQuery = queryLog.find(({ sql }) =>
      sql.includes('FROM backup_size_alerts alerts')
    )
    assert.ok(alertRowsQuery)
    assert.match(alertRowsQuery.sql, /ORDER BY alerts\.created_at DESC, alerts\.id DESC/)
    assert.match(alertRowsQuery.sql, /LIMIT \? OFFSET \?/)
    assert.deepEqual(alertRowsQuery.params, [10, 0])
    const alertDisplayNameQuery = queryLog.find(({ sql }) =>
      sql.includes('FROM backup_scan_results results')
    )
    assert.ok(alertDisplayNameQuery)
    assert.deepEqual(alertDisplayNameQuery.params, [100, 4])

    checksToReturn = []
    queryLog.length = 0
    const emptyChecksResponse = await request(
      server,
      '/api/backup/size-monitoring/checks?limit=10&offset=0'
    )

    assert.equal(emptyChecksResponse.status, 200)
    assert.equal(emptyChecksResponse.body.total, 0)
    assert.deepEqual(emptyChecksResponse.body.data, [])
    assert.equal(
      queryLog.some(({ sql }) => sql.includes('FROM backup_files bf')),
      false
    )
    assert.equal(
      queryLog.some(({ sql }) => /IN\s*\(\s*\)/i.test(sql)),
      false
    )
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
