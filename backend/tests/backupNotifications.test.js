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

test('GET /api/backup/notifications reads alerts without writes or backfill', async () => {
  const expectedRows = [{
    id: 8,
    scanId: 31,
    sourceId: 4,
    sourceCode: 'local',
    sourceName: 'Local Backup',
    groupKey: 'daily/database.sql',
    currentSizeBytes: '1500',
    previousSizeBytes: '1000',
    average7dSizeBytes: '1000',
    changeVsPreviousPct: '50.00',
    changeVsAvg7Pct: '50.00',
    alertReason: '50% vs the previous day',
    createdAt: '2026-12-11T00:00:00.000Z',
    scannedAt: '2026-12-11T00:00:00.000Z'
  }]
  const queries = []
  const originalExecute = pool.query
  const originalGetConnection = pool.getConnection
  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  pool.query = async (sql, params) => {
    queries.push({ sql: sql.replace(/\$\d+/g, '?'), params })

    if (sql.includes('COUNT(*) AS total')) {
      return { rows: [{ total: '1' }] }
    }

    return { rows: expectedRows }
  }
  pool.getConnection = async () => {
    throw new Error('Notification reads must not start historical backfill')
  }

  try {
    const response = await request(
      server,
      '/api/backup/notifications?limit=25&offset=5'
    )

    assert.equal(response.status, 200)
    assert.deepEqual(response.body, {
      success: true,
      total: 1,
      data: expectedRows
    })
    assert.equal('displayName' in response.body.data[0], false)
    assert.equal(queries.length, 2)
    assert.match(queries[0].sql, /^\s*SELECT COUNT\(\*\)/i)
    assert.match(queries[1].sql, /^\s*SELECT/i)
    assert.match(queries[1].sql, /FROM backup_size_alerts alerts/)
    assert.match(queries[1].sql, /INNER JOIN backup_scans scans/)
    assert.match(queries[1].sql, /INNER JOIN backup_sources sources/)
    assert.match(
      queries[1].sql,
      /ORDER BY alerts\.created_at DESC, alerts\.id DESC/
    )
    assert.deepEqual(queries[1].params, [25, 5])
    assert.equal(
      queries.some(({ sql }) => sql.includes('FROM backup_scan_results results')),
      false
    )
    assert.ok(queries.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))
    assert.doesNotMatch(queries[0].sql + queries[1].sql, /\b(INSERT|UPDATE|DELETE)\b/i)

    const invalidResponse = await request(
      server,
      '/api/backup/notifications?limit=0'
    )
    assert.equal(invalidResponse.status, 400)
    assert.deepEqual(invalidResponse.body, {
      success: false,
      message: 'limit must be between 1 and 500 and offset must be a non-negative integer'
    })
    assert.equal(queries.length, 2)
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
