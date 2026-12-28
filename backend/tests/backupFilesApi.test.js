const test = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const http = require('node:http')

const pool = require('../config/database')
const backupRoutes = require('../routes/backupRoutes')

function request(server, path) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: server.address().port, path }, (response) => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', (chunk) => { body += chunk })
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(body) }))
    }).on('error', reject)
  })
}

test('GET /api/backup/files combines the latest completed scan for each source', async () => {
  const originalQuery = pool.query
  const queries = []
  const app = express()
  app.use('/api/backup', backupRoutes)
  const server = app.listen(0, '127.0.0.1')

  pool.query = async (sql, params = []) => {
    queries.push({ sql, params })
    if (sql.includes('SELECT id, started_at AS "checkedAt"')) {
      return { rows: [{ id: 64, checkedAt: new Date('2026-12-23T04:37:39.685Z') }] }
    }
    if (
  sql.includes('FROM backup_sources bs') &&
  sql.includes('LEFT JOIN backup_scan_results')
) {
  return {
    rows: [
      {
        sourceId: 'CLOUD',
        sourceName: 'Cloud Backup',
        location: 'OneDrive',
        scanResultId: 630,
        scanStatus: 'Success',
        storedFileCount: '324',
        storedSizeBytes: '1000',
        latestBackup: new Date('2026-12-20T22:44:08Z')
      },
      {
        sourceId: 'HQ-SHARE',
        sourceName: 'HQ Backup Share',
        location: '\\\\172.19.20.41\\backupsql',
        scanResultId: 631,
        scanStatus: 'Success',
        storedFileCount: '324',
        storedSizeBytes: '2000',
        latestBackup: new Date('2026-12-20T22:44:08Z')
      },
      {
        sourceId: 'CUSTOM-DDECB5739D0F',
        sourceName: 'BackupGuard Test',
        location: 'C:\\BackupGuard-Test',
        scanResultId: 640,
        scanStatus: 'Success',
        storedFileCount: '7',
        storedSizeBytes: '300',
        latestBackup: new Date('2026-12-23T04:15:09Z')
      }
    ]
  }
}
    if (
  sql.includes('FROM backup_files bf') &&
  sql.includes('INNER JOIN backup_scan_results sr')
) {
  return {
    rows: [
      {
        fileName: 'cloud.bak',
        sizeBytes: '1000',
        modifiedAt: new Date('2026-12-20T22:44:08Z'),
        sourceId: 'CLOUD',
        sourceName: 'Cloud Backup'
      },
      {
        fileName: 'hq.bak',
        sizeBytes: '2000',
        modifiedAt: new Date('2026-12-20T22:44:08Z'),
        sourceId: 'HQ-SHARE',
        sourceName: 'HQ Backup Share'
      },
      {
        fileName: 'test.bak',
        sizeBytes: '300',
        modifiedAt: new Date('2026-12-23T04:15:09Z'),
        sourceId: 'CUSTOM-DDECB5739D0F',
        sourceName: 'BackupGuard Test'
      }
    ]
  }
}
    throw new Error(`Unexpected query: ${sql}`)
  }

  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    const response = await request(server, '/api/backup/files')
    assert.equal(response.status, 200)
    assert.equal(response.body.success, true)
    assert.equal(response.body.data.fileCount, 3)
    assert.deepEqual(response.body.data.sources.map((source) => source.status), ['FOUND', 'FOUND', 'FOUND'])
    assert.deepEqual(response.body.data.files.map((file) => file.sourceId), ['CLOUD', 'HQ-SHARE', 'CUSTOM-DDECB5739D0F'])
    assert.ok(queries.some(({ sql }) =>
  sql.includes('LEFT JOIN backup_scan_results')
))
assert.ok(queries.some(({ sql }) =>
  sql.includes('INNER JOIN backup_scan_results sr')
))
  } finally {
    pool.query = originalQuery
    if (server.listening) await new Promise((resolve) => server.close(resolve))
  }
})
