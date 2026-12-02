
const express = require('express')
const cors = require('cors')
require('dotenv').config()

const backupRoutes = require('./routes/backupRoutes')

const app = express()
const PORT = process.env.PORT || 5000

app.use(cors())
app.use(express.json())

// หน้าแรก
app.get('/', (req, res) => {
  res.json({
    success: true,
    system: 'BackupGuard',
    message: 'Backend is running'
  })
})

// ตรวจสอบ API
app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'Online',
    message: 'BackupGuard API is working'
  })
})

// Backup API
app.use('/api/backup', backupRoutes)

// เปิด Server
app.listen(PORT, () => {
  console.log('-----------------------------')
  console.log('BackupGuard Backend Started')
  console.log(`http://localhost:${PORT}`)
  console.log('-----------------------------')
})

