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
      response.on('data', (chunk) => { body += chunk })
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(body) }))
    }).on('error', reject)
  })
}

test('GET /api/backup/dashboard-history returns one latest completed result per source/day without writes', async () => {
  const originalQuery = pool.query
  const queryLog = []
  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.query = async (sql, params) => {
    queryLog.push({ sql, params })
    return {
      rows: [{
        scanResultId: 630,
        scanId: 63,
        startedAt: new Date('2026-12-23T01:00:12.000Z'),
        endedAt: new Date('2026-12-23T01:00:22.000Z'),
        durationSeconds: '10',
        overallStatus: 'Success',
        resultStatus: 'Success',
        totalFiles: 324,
        errorMessage: null,
        sourceId: 'HQ-SHARE',
        source: 'HQ Backup Share'
      }]
    }
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const response = await request(server, '/api/backup/dashboard-history')
    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
    assert.equal(response.body.total, 1)
    assert.equal(response.body.data[0].scanId, 63)
    assert.equal(response.body.data[0].result, 'Success')
    assert.equal(response.body.data[0].totalFiles, 324)
    assert.equal(queryLog.length, 1)
    assert.match(queryLog[0].sql, /ROW_NUMBER\(\) OVER/i)
    assert.match(queryLog[0].sql, /PARTITION BY s\.started_at::date, sr\.source_id/i)
    assert.match(queryLog[0].sql, /ORDER BY s\.started_at DESC, s\.id DESC, sr\.id DESC/i)
    assert.match(queryLog[0].sql, /WHERE daily_rank = 1/i)
    assert.ok(queryLog.every(({ sql }) => /^\s*WITH\b/i.test(sql)))
  } finally {
    pool.query = originalQuery
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
      })
    }
  }
})
