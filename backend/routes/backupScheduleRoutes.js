
const express = require('express')
const router = express.Router()
const pool = require('../config/database')

const {
  calculateNextRunUtc,
} = require('../services/backupScheduler')

const ALLOWED_DAYS = new Set([0, 1, 2, 3, 4, 5, 6])
const ALLOWED_SOURCES = new Set(['All Sources'])
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/


function formatUtcDate(value) {
  if (!value) return null

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null

    // PostgreSQL timestamp without time zone is parsed by pg
    // using the Node.js local timezone. Rebuild the stored
    // clock components as UTC to preserve the original value.
    return new Date(Date.UTC(
      value.getFullYear(),
      value.getMonth(),
      value.getDate(),
      value.getHours(),
      value.getMinutes(),
      value.getSeconds(),
      value.getMilliseconds()
    )).toISOString()
  }

  const text = String(value).trim()
  if (!text) return null

  // Preserve UTC-naive timestamp values from PostgreSQL.
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(text)) {
    return `${text.replace(' ', 'T').replace(/Z$/, '')}Z`
  }

  return null
}


function toApiRow(row) {
  return {
    id: row.id,
    dayOfWeek: Number(row.day_of_week),
    dayName: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][Number(row.day_of_week)] || 'Unknown',
    time: String(row.run_time).slice(0, 5),
    source: row.source,
    status: row.status,
    nextRunAt: formatUtcDate(row.next_run_at),
    lastRunAt: formatUtcDate(row.last_run_at),
    lastRunStatus: row.last_run_status,
    lastError: row.last_error,
  }
}

// GET all schedules
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT *
      FROM backup_schedules
      ORDER BY day_of_week DESC, run_time ASC
    `)

    res.json({
      success: true,
      timezone: 'Asia/Bangkok',
      data: result.rows.map(toApiRow),
    })
  } catch (error) {
    console.error('GET BACKUP SCHEDULES ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to load backup schedules',
    })
  }
})

// Update schedule time
router.put('/:id', async (req, res) => {
  const id = Number(req.params.id)
  const { time, source } = req.body || {}

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    typeof time !== 'string' ||
    !TIME_PATTERN.test(time) ||
    !ALLOWED_SOURCES.has(source)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid schedule settings.',
    })
  }

  try {
    const existing = await pool.query(
      `SELECT id, day_of_week
       FROM backup_schedules
       WHERE id = $1`,
      [id]
    )

    if (
      !existing.rows.length ||
      !ALLOWED_DAYS.has(Number(existing.rows[0].day_of_week))
    ) {
      return res.status(404).json({
        success: false,
        message: 'Schedule not found',
      })
    }

    const nextRun = calculateNextRunUtc(
      Number(existing.rows[0].day_of_week),
      time
    )

    const updated = await pool.query(
      `UPDATE backup_schedules
       SET run_time = $1,
           source = $2,
           next_run_at = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $4
       RETURNING *`,
      [`${time}:00`, source, nextRun, id]
    )

    res.json({
      success: true,
      data: toApiRow(updated.rows[0]),
    })
  } catch (error) {
    console.error('UPDATE BACKUP SCHEDULE ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to update backup schedule',
    })
  }
})

// Pause or resume schedule
router.patch('/:id/status', async (req, res) => {
  const id = Number(req.params.id)
  const { status } = req.body || {}

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    !['Active', 'Paused'].includes(status)
  ) {
    return res.status(400).json({
      success: false,
      message: 'Invalid schedule status',
    })
  }

  try {
    const existing = await pool.query(
      `SELECT *
       FROM backup_schedules
       WHERE id = $1`,
      [id]
    )

    if (!existing.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Schedule not found',
      })
    }

    const schedule = existing.rows[0]

    const nextRun =
      status === 'Active'
        ? calculateNextRunUtc(
            Number(schedule.day_of_week),
            String(schedule.run_time).slice(0, 5)
          )
        : null

    const updated = await pool.query(
      `UPDATE backup_schedules
       SET status = $1,
           next_run_at = $2,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $3
       RETURNING *`,
      [status, nextRun, id]
    )

    res.json({
      success: true,
      data: toApiRow(updated.rows[0]),
    })
  } catch (error) {
    console.error('CHANGE BACKUP SCHEDULE STATUS ERROR:', error)

    res.status(500).json({
      success: false,
      message: 'Unable to change schedule status',
    })
  }
})

module.exports = router
