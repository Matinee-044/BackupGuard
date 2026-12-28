const test = require('node:test')
const assert = require('node:assert/strict')

const {
  aggregateFilesByGroup,
  buildGroupKey,
  buildLegacyGroupKey,
  evaluateComparison,
  formatAverageSize,
  recordScanSizeChecks
} = require('../services/backupSizeMonitoring')

function createMonitoringConnection({
  currentSize = 121,
  historicalSizes = Array(7).fill(100),
  missingDates = [],
  missingGroupDates = [],
  currentFiles,
  currentResults = [{
    scanId: 99,
    scanResultId: 900,
    sourceId: 1,
    scanDate: '2026-12-10'
  }],
  historicalRows: providedHistoricalRows,
  existingChecks: initialChecks = []
} = {}) {
  const state = {
    checks: [],
    alerts: [],
    queries: [],
    legacyKeyUpdates: 0
  }
  const historicalRows = providedHistoricalRows || Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 9 - index))
      .toISOString()
      .slice(0, 10)
    const fileName = `database_backup_${date.replace(/-/g, '_')}_120000_${String(index + 1).padStart(7, '0')}.bak`

    return {
      scanResultId: index + 1,
      sourceId: 1,
      scanDate: date,
      fileName: missingGroupDates.includes(date)
        ? null
        : fileName,
      filePath: missingGroupDates.includes(date)
        ? null
        : `C:\\backups\\daily\\${fileName}`,
      fileId: index + 1,
      modifiedAt: `${date}T12:00:00.000Z`,
      sizeBytes: historicalSizes[index]
    }
  }).filter((row) => !missingDates.includes(row.scanDate))
  const currentScanFiles = currentFiles || [{
    sourceId: 1,
    fileId: 9000,
    fileName: 'database_backup_2026_12_10_120000_0000999.bak',
    filePath: 'C:\\backups\\daily\\database_backup_2026_12_10_120000_0000999.bak',
    modifiedAt: '2026-12-10T12:00:00.000Z',
    sizeBytes: currentSize
  }]

  const connection = {
    async query(sql, params = []) {
      state.queries.push({ sql, params })

      if (sql.includes('LEFT JOIN backup_files bf')) {
        return { rows: historicalRows }
      }

      if (sql.includes('FROM backup_scans s')) {
        return { rows: currentResults }
      }

      if (sql.includes('FROM backup_scan_results sr') && sql.includes('ORDER BY sr.source_id, bf.id')) {
        return { rows: currentScanFiles }
      }

      if (sql.includes('UPDATE backup_size_checks') && sql.includes('SET group_key = $1')) {
        const [newGroupKey, scanResultId, sourceId, oldGroupKey] = arguments[1]
        const legacyCheck = initialChecks.find((row) =>
          String(row.scanResultId) === String(scanResultId) &&
          String(row.sourceId) === String(sourceId) &&
          row.groupKey === oldGroupKey
        )
        if (legacyCheck) {
          legacyCheck.groupKey = newGroupKey
          state.legacyKeyUpdates += 1
        }
        return { rows: [], rowCount: legacyCheck ? 1 : 0 }
      }

      if (sql.includes('FROM backup_size_checks')) {
        return { rows: [...initialChecks, ...state.checks.map((values) => ({
          scanResultId: values[0],
          sourceId: values[1],
          groupKey: values[2]
        }))] }
      }

      if (sql.includes('FROM backup_size_alerts')) {
        return { rows: state.alerts.map((values) => ({
          sourceId: values[1],
          groupKey: values[2]
        })) }
      }

      if (sql.includes('INSERT INTO backup_size_checks')) {
        assert.match(sql, /previous_size_bytes/)
        assert.match(sql, /average_7d_size_bytes/)
        assert.match(sql, /change_vs_previous_pct/);
        assert.match(sql, /change_vs_avg7_pct/)
        state.checks.push(arguments[1])
        return { rows: [], rowCount: 1 }
      }

      if (sql.includes('INSERT INTO backup_size_alerts')) {
        assert.match(sql, /previous_day_size_bytes/)
        assert.match(sql, /change_previous_percent/)
        assert.match(sql, /change_average_percent/)
        state.alerts.push(arguments[1])
        return { rows: [], rowCount: 1 }
      }

      throw new Error(`Unexpected monitoring query: ${sql}`)
    }
  }

  return { connection, state }
}

function backupFile({
  sourceId = 1,
  fileId,
  fileName,
  modifiedAt,
  sizeBytes,
  folder = 'C:\\backups\\daily'
}) {
  return {
    sourceId,
    fileId,
    fileName,
    filePath: `${folder}\\${fileName}`,
    modifiedAt,
    sizeBytes
  }
}

test('observed backup date, time, and job suffix normalize to the same group', () => {
  const firstKey = buildGroupKey(
    'C:\\backups\\daily\\PurchaseYL_backup_2026_11_23_015052_1823107.bak',
    'PurchaseYL_backup_2026_11_23_015052_1823107.bak'
  )
  const nextKey = buildGroupKey(
    'C:\\backups\\daily\\PurchaseYL_backup_2026_11_26_015014_3969342.bak',
    'PurchaseYL_backup_2026_11_26_015014_3969342.bak'
  )
  const jobOnlyKey = buildGroupKey(
    'C:\\backups\\daily\\PurchaseYL_backup_9579502.bak',
    'PurchaseYL_backup_9579502.bak'
  )

  assert.equal(firstKey, nextKey)
  assert.equal(firstKey, jobOnlyKey)
  assert.equal(firstKey, 'C:/backups/daily/purchaseyl_backup.bak')
})

test('normalization preserves digits in the stem and leaves unverified formats intact', () => {
  const dbfaKey = buildGroupKey(
    'C:\\backups\\dbfa_dbj5_backup_2026_11_23_015052_1823107.bak',
    'dbfa_dbj5_backup_2026_11_23_015052_1823107.bak'
  )
  const drcbjKey = buildGroupKey(
    'C:\\backups\\DRCBJ1_backup_2026_11_23_015052_1823107.bak',
    'DRCBJ1_backup_2026_11_23_015052_1823107.bak'
  )
  const noSuffixKey = buildGroupKey(
    'C:\\backups\\purchaseyl_backup.bak',
    'purchaseyl_backup.bak'
  )
  const invalidDateName = 'database_backup_2026_02_30_015052_1823107.bak'
  const invalidDateKey = buildGroupKey(
    `C:\\backups\\${invalidDateName}`,
    invalidDateName
  )
  const otherExtension = 'database_backup_2026_11_23_015052_1823107.zip'
  const otherExtensionKey = buildGroupKey(
    `C:\\backups\\${otherExtension}`,
    otherExtension
  )

  assert.equal(dbfaKey, 'C:/backups/dbfa_dbj5_backup.bak')
  assert.equal(drcbjKey, 'C:/backups/drcbj1_backup.bak')
  assert.equal(noSuffixKey, 'C:/backups/purchaseyl_backup.bak')
  assert.equal(
    invalidDateKey,
    'C:/backups/database_backup_2026_02_30_015052_1823107.bak'
  )
  assert.equal(
    otherExtensionKey,
    'C:/backups/database_backup_2026_11_23_015052_1823107.zip'
  )
})

test('group keys preserve folder boundaries and fit the alert schema', () => {
  const fileName = 'database_backup_2026_11_23_015052_1823107.bak'
  const firstFolder = buildGroupKey(
    `C:\\${'long-folder\\'.repeat(60)}${fileName}`,
    fileName
  )
  const secondFolder = buildGroupKey(
    `C:\\other\\${fileName}`,
    fileName
  )

  assert.notEqual(firstFolder, secondFolder)
  assert.ok(firstFolder.length <= 500)
})

test('same names in different sources or folders remain separate groups', () => {
  const groups = aggregateFilesByGroup([
    {
      sourceId: 1,
      filePath: 'C:\\backups\\one\\purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileName: 'purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileId: 10,
      modifiedAt: '2026-11-23T09:00:00.000Z',
      sizeBytes: 120
    },
    {
      sourceId: 1,
      filePath: 'C:\\backups\\two\\purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileName: 'purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileId: 11,
      modifiedAt: '2026-11-23T09:00:00.000Z',
      sizeBytes: 80
    },
    {
      sourceId: 2,
      filePath: 'C:\\backups\\one\\purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileName: 'purchaseyl_backup_2026_11_23_015052_1823107.bak',
      fileId: 12,
      modifiedAt: '2026-11-23T09:00:00.000Z',
      sizeBytes: 50
    }
  ])
  const sourceOneGroups = groups.get('1')
  const sourceTwoGroups = groups.get('2')

  assert.equal(sourceOneGroups.size, 2)
  assert.equal(sourceTwoGroups.size, 1)
  assert.equal(
    sourceOneGroups.get('C:/backups/one/purchaseyl_backup.bak').sizeBytes,
    120n
  )
  assert.equal(
    sourceOneGroups.get('C:/backups/two/purchaseyl_backup.bak').sizeBytes,
    80n
  )
  assert.equal(
    sourceTwoGroups.get('C:/backups/one/purchaseyl_backup.bak').sizeBytes,
    50n
  )
})

test('one file is selected per group using modified time and deterministic fallbacks', () => {
  const groups = aggregateFilesByGroup([
    backupFile({
      fileId: 10,
      fileName: 'purchaseyl_backup_2026_11_23_015052_1823107.bak',
      modifiedAt: '2026-11-23T09:00:00.000Z',
      sizeBytes: 120
    }),
    backupFile({
      fileId: 11,
      fileName: 'purchaseyl_backup_2026_11_26_015014_3969342.bak',
      modifiedAt: '2026-11-23T10:00:00.000Z',
      sizeBytes: 80
    }),
    backupFile({
      fileId: 12,
      fileName: 'purchaseyl_backup_2026_11_30_015342_1375031.bak',
      modifiedAt: '2026-11-23T10:00:00.000Z',
      sizeBytes: 65
    }),
    backupFile({
      fileId: 13,
      fileName: 'purchaseyl_backup_2026_12_01_015342_1375031.bak',
      modifiedAt: null,
      sizeBytes: 900
    })
  ])
  const group = groups.get('1').get(
    'C:/backups/daily/purchaseyl_backup.bak'
  )

  assert.equal(group.sizeBytes, 65n)
  assert.equal(
    group.displayName,
    'purchaseyl_backup_2026_11_30_015342_1375031.bak'
  )
  assert.equal(group.fileId, 12)

  const nullTimeGroups = aggregateFilesByGroup([
    backupFile({
      fileId: 20,
      fileName: 'purchaseyl_backup_2026_11_23_015052_1823107.bak',
      modifiedAt: null,
      sizeBytes: 45
    }),
    backupFile({
      fileId: 21,
      fileName: 'purchaseyl_backup_2026_11_26_015014_3969342.bak',
      modifiedAt: null,
      sizeBytes: 70
    })
  ])

  assert.equal(
    nullTimeGroups.get('1').get('C:/backups/daily/purchaseyl_backup.bak').sizeBytes,
    70n
  )
})

test('scan checks use a single selected file per group across scans', async () => {
  const currentFiles = [
    backupFile({
      fileId: 901,
      fileName: 'database_backup_2026_12_10_090000_0000901.bak',
      modifiedAt: '2026-12-10T09:00:00.000Z',
      sizeBytes: 80
    }),
    backupFile({
      fileId: 902,
      fileName: 'database_backup_2026_12_10_120000_0000902.bak',
      modifiedAt: '2026-12-10T12:00:00.000Z',
      sizeBytes: 150
    })
  ]
  const historicalRows = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(2026, 11, 9 - index))
      .toISOString()
      .slice(0, 10)
    const fileName = `database_backup_${date.replace(/-/g, '_')}_120000_${String(index + 1).padStart(7, '0')}.bak`

    return {
      scanResultId: index + 1,
      sourceId: 1,
      scanDate: date,
      fileId: index + 1,
      fileName,
      filePath: `C:\\backups\\daily\\${fileName}`,
      modifiedAt: `${date}T12:00:00.000Z`,
      sizeBytes: index === 0 ? 100 : 100
    }
  })
  historicalRows.push({
    ...historicalRows[0],
    fileId: 99,
    fileName: 'database_backup_2026_12_09_130000_0000099.bak',
    modifiedAt: '2026-12-09T13:00:00.000Z',
    sizeBytes: 110
  })
  const { connection, state } = createMonitoringConnection({
    currentFiles,
    historicalRows
  })

  assert.equal(await recordScanSizeChecks(connection, 99000), 1)
  assert.equal(state.checks.length, 1)
  assert.equal(state.checks[0][3], '150')
  assert.equal(state.checks[0][4], '110')
  assert.equal(state.checks[0][5], '101.43')
})

test('source IDs use separate SQL parameters when querying files and existing checks', async () => {
  const currentResults = [
    { scanId: 99, scanResultId: 900, sourceId: 1, scanDate: '2026-12-10' },
    { scanId: 99, scanResultId: 901, sourceId: 2, scanDate: '2026-12-10' }
  ]
  const currentFiles = [1, 2].map((sourceId) => backupFile({
    sourceId,
    fileId: 900 + sourceId,
    fileName: 'purchaseyl_backup_2026_12_10_120000_0000999.bak',
    modifiedAt: '2026-12-10T12:00:00.000Z',
    sizeBytes: 100
  }))
  const { connection, state } = createMonitoringConnection({
    currentResults,
    currentFiles,
    historicalRows: []
  })

  assert.equal(await recordScanSizeChecks(connection, 99010), 2)
  assert.equal(state.checks.length, 2)

  const historyQuery = state.queries.find(({ sql }) =>
    sql.includes('LEFT JOIN backup_files bf')
  )
  const checkQuery = state.queries.find(({ sql }) =>
    sql.includes('FROM backup_size_checks')
  )

  assert.match(historyQuery.sql, /sr\.source_id = ANY\(\$1\)/)
  assert.deepEqual(historyQuery.params, [[1, 2], 99010, '2026-12-10'])
  assert.match(checkQuery.sql, /scan_result_id = ANY\(\$1\)/)
  assert.deepEqual(checkQuery.params, [[900, 901]])
})

test('legacy check keys do not create duplicate checks under new group keys', async () => {
  const fileName = 'database_backup_2026_12_10_120000_0000999.bak'
  const filePath = `C:\\backups\\daily\\${fileName}`
  const { connection, state } = createMonitoringConnection({
    existingChecks: [{
      scanResultId: 900,
      sourceId: 1,
      groupKey: buildLegacyGroupKey(filePath, fileName)
    }]
  })

  assert.equal(await recordScanSizeChecks(connection, 99011), 0)
  assert.equal(state.checks.length, 0)
  assert.equal(state.legacyKeyUpdates, 1)
  assert.equal(
    state.queries.filter(({ sql }) => sql.includes('SET group_key = $1')).length,
    1
  )
  assert.equal(
    state.queries.find(({ sql }) => sql.includes('SET group_key = $1')).params[0],
    buildGroupKey(filePath, fileName)
  )
})

test('percentage thresholds flag increases and decreases only above 20 percent', () => {
  assert.deepEqual(evaluateComparison(120n, 100n), {
    status: 'Normal',
    changePct: '20.00',
    isAbnormal: false
  })
  assert.equal(evaluateComparison(121n, 100n).status, 'Warning')
  assert.equal(evaluateComparison(80n, 100n).status, 'Normal')
  assert.equal(evaluateComparison(79n, 100n).status, 'Warning')
  assert.equal(evaluateComparison(79n, 700n, 7).changePct, '-21.00')
  assert.equal(evaluateComparison(79n, 700n, 7).status, 'Warning')
})

test('missing history and zero-byte baselines are never reported as Normal changes', () => {
  assert.deepEqual(evaluateComparison(100n, null), {
    status: 'Insufficient',
    changePct: null,
    isAbnormal: false
  })
  assert.deepEqual(evaluateComparison(100n, 0n), {
    status: 'Warning',
    changePct: null,
    isAbnormal: true
  })
  assert.equal(evaluateComparison(0n, 0n).changePct, '0.00')
})

test('7-day average is rounded to two decimal places', () => {
  assert.equal(formatAverageSize(280n, 7), '40.00')
  assert.equal(formatAverageSize(1n, 7), '0.14')
})

test('records checks and one deduplicated alert using the existing database columns', async () => {
  const { connection, state } = createMonitoringConnection()

  assert.equal(await recordScanSizeChecks(connection, 99001), 1)
  assert.equal(await recordScanSizeChecks(connection, 99001), 0)
  assert.equal(state.checks.length, 1)
  assert.equal(state.alerts.length, 1)

  assert.equal(state.checks[0][3], '121')
  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], '100.00')
  assert.equal(state.checks[0][6], '21.00')
  assert.equal(state.checks[0][7], '21.00')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Warning')

  assert.equal(state.alerts[0][0], 99001)
  assert.equal(state.alerts[0][3], '121')
  assert.equal(state.alerts[0][4], '100')
  assert.equal(state.alerts[0][5], '100.00')
  assert.equal(state.alerts[0][6], '21.00')
  assert.equal(state.alerts[0][7], '21.00')
  assert.match(state.alerts[0][8], /21\.00%/)
})

test('compares previous day and seven-day average against separate baselines', async () => {
  const { connection, state } = createMonitoringConnection({
    currentSize: 160,
    historicalSizes: [100, 110, 120, 130, 140, 150, 160]
  })

  await recordScanSizeChecks(connection, 99002)

  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], '130.00')
  assert.equal(state.checks[0][6], '60.00')
  assert.equal(state.checks[0][7], '23.08')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Warning')
})

test('missing previous calendar day falls back to the latest earlier successful scan', async () => {
  const missingPreviousDate = '2026-12-09'
  const { connection, state } = createMonitoringConnection({
    missingDates: [missingPreviousDate]
  })

  await recordScanSizeChecks(connection, 99003)

  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], '100.00')
  assert.equal(state.checks[0][6], '21.00')
  assert.equal(state.checks[0][7], '21.00')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Warning')
  assert.equal(state.alerts.length, 1)
})

test('a successful scan with no file in the group falls back to an earlier valid group sample', async () => {
  const { connection, state } = createMonitoringConnection({
    missingGroupDates: ['2026-12-09']
  })

  await recordScanSizeChecks(connection, 99004)

  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], '100.00')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Warning')
  assert.equal(state.alerts.length, 1)
})

test('a missing older day is skipped in the available-day average', async () => {
  const { connection, state } = createMonitoringConnection({
    missingDates: ['2026-12-06']
  })

  await recordScanSizeChecks(connection, 99005)

  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], '100.00')
  assert.equal(state.checks[0][6], '21.00')
  assert.equal(state.checks[0][7], '21.00')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Warning')
  assert.equal(state.alerts.length, 1)
})

test('7-day average remains Insufficient when fewer than three scan days are available', async () => {
  const { connection, state } = createMonitoringConnection({
    missingDates: ['2026-12-09', '2026-12-08', '2026-12-07', '2026-12-06', '2026-12-05']
  })

  await recordScanSizeChecks(connection, 99007)

  assert.equal(state.checks[0][4], '100')
  assert.equal(state.checks[0][5], null)
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.checks[0][9], 'Insufficient')
})

test('a decrease beyond 20 percent persists a single negative-change alert', async () => {
  const { connection, state } = createMonitoringConnection({
    currentSize: 79
  })

  await recordScanSizeChecks(connection, 99006)
  await recordScanSizeChecks(connection, 99006)

  assert.equal(state.checks[0][6], '-21.00')
  assert.equal(state.checks[0][8], 'Warning')
  assert.equal(state.alerts.length, 1)
  assert.equal(state.alerts[0][6], '-21.00')
  assert.match(state.alerts[0][8], /-21\.00%/)
})
