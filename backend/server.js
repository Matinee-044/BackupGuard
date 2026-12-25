
const express = require('express')
const cors = require('cors')
require('dotenv').config()

const { testConnection } = require('./config/database')

const backupRoutes = require('./routes/backupRoutes')
const sourceRoutes = require('./routes/sourceRoutes')
const scheduleRoutes = require('./routes/backupScheduleRoutes')

const {
  startBackupScheduler,
  stopBackupScheduler,
} = require('./services/backupScheduler')

const { getTokenStatus } = require('./services/tokenService')

const app = express()
const PORT = Number(process.env.PORT || 5000)

app.use(cors())
app.use(express.json())

// Request Logger
app.use((req, res, next) => {
  console.log('[REQUEST]', req.method, req.originalUrl)
  next()
})

// Home
app.get('/', (req, res) => {
  res.json({
    success: true,
    system: 'BackupGuard',
    message: 'Backend is running',
  })
})

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'Online',
    message: 'BackupGuard API is working',
  })
})

// Token Status
app.get('/api/token/status', (req, res) => {
  res.json({
    success: true,
    token: getTokenStatus(),
  })
})

// Schedule API - ต้องอยู่ก่อน Backup API
app.use('/api/backup/schedules', scheduleRoutes)

app.get('/api/backup/schedules-test', (req, res) => {
  res.json({
    success: true,
    message: 'Schedule route is working',
  })
})

// Backup Source Management API (CRUD + connection test)
app.use('/api/backup/source-management', sourceRoutes)

// Existing Backup API
app.use('/api/backup', backupRoutes)

// Unmatched Route - ต้องอยู่ท้ายสุด
app.use((req, res) => {
  console.log('[UNMATCHED ROUTE]', req.method, req.originalUrl)

  res.status(404).json({
    success: false,
    message: 'Route not found',
    method: req.method,
    path: req.originalUrl,
  })
})

// Start Server
const server = app.listen(PORT, async () => {
  console.log('-----------------------------')
  console.log('BackupGuard Backend Started')
  console.log(`http://localhost:${PORT}`)
  console.log('-----------------------------')

  try {
    const databaseConnected = await testConnection()

    if (!databaseConnected) {
      console.error('Database is unavailable. Backup Scheduler will not start.');
      return;
    }

    await startBackupScheduler({ port: PORT })
  } catch (error) {
    console.error(
      'BackupGuard startup initialization failed:',
      error
    )
  }
})

// Graceful Shutdown
async function shutdown() {
  console.log('Stopping BackupGuard...')

  stopBackupScheduler()

  server.close(() => {
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
