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

test('backup status includes the latest successful completion and preserves existing fields', async () => {
  const originalExecute = pool.query
  const queryLog = []
  const latestCompletedScan = {
    id: 8,
    checkedAt: new Date('2026-12-10T10:00:00.000Z')
  }
  let latestSuccessfulScan = {
    lastSuccessfulScanAt: new Date('2026-12-09T12:30:00.000Z')
  }
  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.query = async (sql, params) => {
    queryLog.push({ sql: sql.replace(/\$\d+/g, '?'), params })

    if (sql.includes('completed_at AS "lastSuccessfulScanAt"')) {
      return { rows: latestSuccessfulScan ? [latestSuccessfulScan] : [] }
    }

    if (sql.includes('SELECT id, started_at AS "checkedAt"')) {
      return { rows: [latestCompletedScan] }
    }

    if (sql.includes('FROM backup_sources bs')) {
      return { rows: [] }
    }

    throw new Error(`Unexpected query: ${sql}`)
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const response = await request(server, '/api/backup/status')

    assert.equal(response.status, 200)
    assert.deepEqual(Object.keys(response.body).sort(), [
      'success',
      'checkedAt',
      'lastSuccessfulScanAt',
      'data'
    ].sort())
    assert.equal(response.body.success, true)
    assert.equal(response.body.checkedAt, '2026-12-10T10:00:00.000Z')
    assert.equal(
      response.body.lastSuccessfulScanAt,
      '2026-12-09T12:30:00.000Z'
    )
    assert.deepEqual(response.body.data, [])

    const successfulScanQuery = queryLog.find(({ sql }) =>
      sql.includes('completed_at AS "lastSuccessfulScanAt"')
    )
    assert.ok(successfulScanQuery)
    assert.match(successfulScanQuery.sql, /scan_status = 'Success'/)
    assert.match(successfulScanQuery.sql, /completed_at IS NOT NULL/)
    assert.match(
      successfulScanQuery.sql,
      /ORDER BY completed_at DESC, id DESC/
    )
    assert.match(successfulScanQuery.sql, /LIMIT 1/)
    assert.ok(queryLog.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))

    latestSuccessfulScan = null
    const noSuccessfulScanResponse = await request(
      server,
      '/api/backup/status'
    )

    assert.equal(noSuccessfulScanResponse.status, 200)
    assert.equal(
      noSuccessfulScanResponse.body.lastSuccessfulScanAt,
      null
    )
    assert.equal(
      noSuccessfulScanResponse.body.checkedAt,
      '2026-12-10T10:00:00.000Z'
    )
    assert.ok(queryLog.every(({ sql }) => /^\s*SELECT\b/i.test(sql)))
  } finally {
    pool.query = originalExecute

    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  }
})
