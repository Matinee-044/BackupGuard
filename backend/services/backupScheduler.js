const pool = require('../config/database')

const TIME_ZONE = 'Asia/Bangkok'
const DAILY_RUN_TIME = '08:00'
const POLL_INTERVAL_MS = 15_000
const SCHEDULER_LOCK_KEY = '8427010800'

let timer = null
let isChecking = false

function bangkokParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(date)

  return Object.fromEntries(parts.map(part => [part.type, part.value]))
}

function weekdayNumber(day) {
  return {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3,
    Thu: 4, Fri: 5, Sat: 6,
  }[day]
}

// Convert a Bangkok wall-clock schedule to a UTC ISO timestamp.
function calculateNextRunUtc(dayOfWeek, time = DAILY_RUN_TIME, from = new Date()) {
  const targetDay = Number(dayOfWeek)
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(String(time).slice(0, 5))

  if (!Number.isInteger(targetDay) || targetDay < 0 || targetDay > 6) {
    throw new Error('dayOfWeek must be an integer from 0 to 6')
  }
  if (!timeMatch) {
    throw new Error('time must use HH:mm format')
  }

  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])
  if (hour > 23 || minute > 59 || Number.isNaN(new Date(from).getTime())) {
    throw new Error('Invalid schedule time or reference date')
  }

  const parts = bangkokParts(new Date(from))
  const today = weekdayNumber(parts.weekday)
  const nowMinutes = Number(parts.hour) * 60 + Number(parts.minute)

  let daysAhead = (targetDay - today + 7) % 7
  if (daysAhead === 0 && hour * 60 + minute <= nowMinutes) {
    daysAhead = 7
  }

  // Build the Bangkok calendar date as UTC midnight, then subtract
  // the fixed UTC+07:00 offset to obtain the correct UTC instant.
  const targetUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day) + daysAhead,
    hour,
    minute,
    0,
    0
  ) - (7 * 60 * 60 * 1000)

  return new Date(targetUtc).toISOString()
}

async function ensureScheduleTable() {
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [SCHEDULER_LOCK_KEY])

    const result = await client.query(`
      SELECT id, day_of_week, run_time, next_run_at
      FROM backup_schedules
      ORDER BY id
      FOR UPDATE
    `)

    const existingDays = new Set()
    for (const row of result.rows) {
      const day = Number(row.day_of_week)
      if (!Number.isInteger(day) || day < 0 || day > 6 || existingDays.has(day)) continue

      existingDays.add(day)

      // Keep existing due dates intact so missed runs can be caught up after restart.
      // Only initialize rows that do not have a next_run_at yet.
      if (!row.next_run_at) {
        const configuredTime = String(row.run_time || DAILY_RUN_TIME).slice(0, 5)
        const nextRun = calculateNextRunUtc(day, configuredTime)

        await client.query(`
          UPDATE backup_schedules
          SET next_run_at = $1,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $2
            AND next_run_at IS NULL
        `, [nextRun, row.id])
      }
    }

    for (let day = 0; day <= 6; day += 1) {
      if (existingDays.has(day)) continue

      const nextRun = calculateNextRunUtc(day, DAILY_RUN_TIME)
      await client.query(`
        INSERT INTO backup_schedules
          (day_of_week, run_time, source, status, next_run_at)
        VALUES ($1, '08:00:00', 'All Sources', 'Active', $2)
      `, [day, nextRun])
    }

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  } finally {
    client.release()
  }
}

async function runDueSchedules(port) {
  if (isChecking) return
  isChecking = true

  let claimedSchedule = null

  try {
    const client = await pool.connect()

    try {
      await client.query('BEGIN')
      // One scheduler instance claims all overdue daily rows as a single unit.
      await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [SCHEDULER_LOCK_KEY])

      const dueResult = await client.query(`
        SELECT id, day_of_week, run_time
        FROM backup_schedules
        WHERE status = 'Active'
          AND next_run_at IS NOT NULL
          AND next_run_at <= (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
        ORDER BY next_run_at ASC, id ASC
        FOR UPDATE
      `)

      if (dueResult.rows.length > 0) {
        claimedSchedule = dueResult.rows[0]

        for (let index = 0; index < dueResult.rows.length; index += 1) {
          const schedule = dueResult.rows[index]
          const configuredTime = String(schedule.run_time || DAILY_RUN_TIME).slice(0, 5)
          const nextRun = calculateNextRunUtc(
            Number(schedule.day_of_week),
            configuredTime
          )

          await client.query(`
            UPDATE backup_schedules
            SET next_run_at = $1,
                last_run_at = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC'),
                last_run_status = $2,
                last_error = NULL,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = $3
          `, [
            nextRun,
            index === 0 ? 'Running' : 'Skipped (combined overdue run)',
            schedule.id,
          ])
        }
      }

      await client.query('COMMIT')
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {})
      throw error
    } finally {
      client.release()
    }

    if (!claimedSchedule) return

    try {
      console.log(`[Backup Scheduler] Starting daily 08:00 scan (schedule ${claimedSchedule.id})`)

      const response = await fetch(`http://127.0.0.1:${port}/api/backup/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trigger: 'scheduled',
          scheduleId: claimedSchedule.id,
        }),
        signal: AbortSignal.timeout(60 * 60 * 1000),
      })

      const result = await response.json().catch(() => ({}))

      if (!response.ok || !result.success) {
        const error = new Error(
          result.error || result.message || `Scan API returned ${response.status}`
        )
        error.status = response.status
        throw error
      }

      await pool.query(`
        UPDATE backup_schedules
        SET last_run_status = $1,
            last_error = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $2
      `, [result.scanStatus || 'Success', claimedSchedule.id])

      console.log(`[Backup Scheduler] Daily scan completed. Scan ID: ${result.scanId}`)
    } catch (error) {
      const wasAlreadyRunning = error.status === 409
      await pool.query(`
        UPDATE backup_schedules
        SET last_run_status = $1,
            last_error = $2,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $3
      `, [
        wasAlreadyRunning ? 'Skipped (scan already running)' : 'Failed',
        String(error.message || error).slice(0, 60000),
        claimedSchedule.id,
      ])

      if (wasAlreadyRunning) {
        console.warn('[Backup Scheduler] Scan was skipped because another scan is already running.')
      } else {
        console.error('[Backup Scheduler] Daily scan failed:', error)
      }
    }
  } catch (error) {
    console.error('[Backup Scheduler] Poll failed:', error)
  } finally {
    isChecking = false
  }
}

async function startBackupScheduler({ port }) {
  await ensureScheduleTable()

  console.log(`[Backup Scheduler] Enabled (${TIME_ZONE}); every day at ${DAILY_RUN_TIME}.`)

  if (timer) clearInterval(timer)

  // Check immediately on startup so overdue runs are caught without waiting 15 seconds.
  await runDueSchedules(port)

  timer = setInterval(() => {
    runDueSchedules(port)
  }, POLL_INTERVAL_MS)

  timer.unref?.()
}

function stopBackupScheduler() {
  if (timer) clearInterval(timer)
  timer = null
}

module.exports = {
  startBackupScheduler,
  stopBackupScheduler,
  calculateNextRunUtc,
}
