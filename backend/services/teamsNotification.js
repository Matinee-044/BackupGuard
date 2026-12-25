const TIME_ZONE = 'Asia/Bangkok'

function formatBytes(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 'ไม่ระบุ'
  }

  const bytes = Number(value)
  if (bytes < 0) return 'ไม่ระบุ'
  if (bytes === 0) return '0 B'

  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  )
  const amount = bytes / (1024 ** unitIndex)
  return `${amount.toLocaleString('en-US', {
    maximumFractionDigits: unitIndex >= 3 ? 2 : 1,
  })} ${units[unitIndex]}`
}

function formatThailandDate(value) {
  const date = value ? new Date(value) : new Date()
  if (Number.isNaN(date.getTime())) return 'ไม่ระบุ'

  return new Intl.DateTimeFormat('th-TH', {
    timeZone: TIME_ZONE,
    dateStyle: 'medium',
    timeStyle: 'medium',
    hour12: false,
  }).format(date)
}

function escapeMarkdown(value) {
  return String(value ?? '-')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}


function statusBadge(status) {
  const value = String(status || '').toLowerCase()
  if (['success', 'completed', 'complete', 'passed', 'found'].includes(value)) {
    return '✓ ผ่าน'
  }
  if (['partial', 'warning', 'not_verified', 'unknown'].includes(value)) {
    return '⚠ ตรวจสอบ'
  }
  if (['failed', 'error', 'unavailable'].includes(value)) {
    return '✕ ไม่ผ่าน'
  }
  return `⚠ ${String(status || 'ไม่ทราบสถานะ')}`
}

function safeCell(value, fallback = '-') {
  return escapeMarkdown(value ?? fallback).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
}

function sourceTable(sources = []) {
  if (!sources.length) return 'ไม่มีข้อมูลแยกตาม Backup Source'

  const rows = [
    '| Backup Source | ผลตรวจ | ไฟล์ | ขนาดรวม |',
    '|---|:---:|---:|---:|',
  ]

  for (const source of sources) {
    const name = safeCell(source.sourceName || source.sourceId || 'ไม่ระบุ Source')
    const status = statusBadge(source.scanStatus || source.status)
    const files = source.fileCount === null || source.fileCount === undefined
      ? '-'
      : Number(source.fileCount).toLocaleString('en-US')
    rows.push(`| ${name} | ${status} | ${files} | ${formatBytes(source.totalSizeBytes)} |`)
  }

  return rows.join('\n')
}

function alertSummary(alerts = []) {
  if (!alerts.length) return '✓ ไม่พบความผิดปกติที่เข้าเงื่อนไขแจ้งเตือน'

  return alerts.slice(0, 8).map((alert) => {
    const source = safeCell(alert.sourceName || 'ไม่ระบุ Source')
    const group = safeCell(alert.groupKey || 'ไม่ระบุกลุ่ม')
    const reason = safeCell(alert.alertReason || 'ขนาดข้อมูลเปลี่ยนแปลงผิดปกติ')
    const previous = alert.changePreviousPercent === null || alert.changePreviousPercent === undefined
      ? 'ไม่มีข้อมูล'
      : `${Number(alert.changePreviousPercent).toFixed(2)}%`
    const average = alert.changeAveragePercent === null || alert.changeAveragePercent === undefined
      ? 'ไม่มีข้อมูล'
      : `${Number(alert.changeAveragePercent).toFixed(2)}%`
    return `⚠ **${source} / ${group}** — ${reason} (เทียบวันก่อน ${previous} · ค่าเฉลี่ย 7 วัน ${average})`
  }).join('\n')
}

function scanHistorySections(history = []) {
  if (!history.length) {
    return [{
      title: 'ประวัติย้อนหลัง 7 วัน',
      text: 'ยังไม่มีประวัติการสแกนในช่วง 7 วันที่ผ่านมา',
      markdown: true,
    }]
  }

  // Sort newest first using the ISO day key, time string and scan ID as tie breakers.
  const sorted = [...history].sort((a, b) => {
    const aKey = `${a.scanDayKey || ''} ${a.scannedAtThailand || ''} ${String(a.scanId || '').padStart(12, '0')}`
    const bKey = `${b.scanDayKey || ''} ${b.scannedAtThailand || ''} ${String(b.scanId || '').padStart(12, '0')}`
    return bKey.localeCompare(aKey)
  })

  const rows = [
    '| วันที่ / เวลา (ไทย) | Scan ID | สถานะ | ไฟล์ | ขนาดรวม |',
    '|---|---:|:---:|---:|---:|',
  ]

  for (const scan of sorted) {
    const date = safeCell(scan.scannedAtThailand || scan.scanDayKey || 'ไม่ระบุเวลา')
    const id = safeCell(scan.scanId ?? '-')
    const status = statusBadge(scan.scanStatus)
    const files = scan.totalFiles === null || scan.totalFiles === undefined
      ? '-'
      : Number(scan.totalFiles).toLocaleString('en-US')
    rows.push(`| ${date} | ${id} | ${status} | ${files} | ${formatBytes(scan.totalSizeBytes)} |`)
  }

  const sections = [{
    title: `ตารางประวัติการสแกนย้อนหลัง 7 วัน (${sorted.length} รายการ)`,
    text: rows.join('\n'),
    markdown: true,
  }]

  // Include source-level detail for the newest scan only to keep the card readable.
  const latest = sorted[0]
  if (latest.sources?.length) {
    sections.push({
      title: `รายละเอียด Backup Source — Scan ID ${latest.scanId ?? '-'}`,
      text: sourceTable(latest.sources),
      markdown: true,
    })
  }

  const latestAlerts = latest.alerts || []
  sections.push({
    title: `ผลตรวจความผิดปกติล่าสุด (${latestAlerts.length})`,
    text: alertSummary(latestAlerts),
    markdown: true,
  })

  return sections
}

async function sendScanNotification({
  scanId,
  scanStatus,
  trigger = 'manual',
  checkedAt,
  totalFiles,
  totalSizeBytes,
  sources = [],
  alerts = [],
  errorMessage,
  sizeMonitoringError,
  scanHistory = [],
} = {}) {
  const webhookUrl = String(process.env.TEAMS_WEBHOOK_URL || '').trim()

  if (!webhookUrl) {
    return { skipped: true, reason: 'TEAMS_WEBHOOK_URL is not configured' }
  }

  let parsedUrl
  try {
    parsedUrl = new URL(webhookUrl)
  } catch {
    throw new Error('TEAMS_WEBHOOK_URL is not a valid URL')
  }

  if (parsedUrl.protocol !== 'https:') {
    throw new Error('TEAMS_WEBHOOK_URL must use HTTPS')
  }

  const isFailed = scanStatus === 'Failed'
  const isPartial = scanStatus === 'Partial'
  const title = 'BackupGuard — สรุปผลการสแกนย้อนหลัง 7 วัน'

  const facts = [
    { name: 'ผลล่าสุด', value: statusBadge(scanStatus) },
    { name: 'Scan ID', value: String(scanId ?? '-') },
    { name: 'เวลาสแกน (ไทย)', value: formatThailandDate(checkedAt) },
    { name: 'จำนวนไฟล์', value: totalFiles === null || totalFiles === undefined ? 'ไม่ระบุ' : Number(totalFiles).toLocaleString('en-US') },
    { name: 'ขนาดรวม', value: formatBytes(totalSizeBytes) },
    { name: 'ประเภท', value: trigger === 'scheduled' ? 'อัตโนมัติ' : 'ผู้ใช้กดสแกน' },
  ]

  const sections = [
    {
      activityTitle: 'BackupGuard | Weekly Report',
      activitySubtitle: 'สรุปสถานะการสำรองข้อมูลย้อนหลัง 7 วัน',
      facts,
      markdown: true,
    },
    {
      title: 'ผลแยกตาม Backup Source — รอบล่าสุด',
      text: sourceTable(sources),
      markdown: true,
    },
    ...scanHistorySections(scanHistory),
  ]

  if (errorMessage) {
    sections.push({
      title: 'รายละเอียดข้อผิดพลาด',
      text: escapeMarkdown(errorMessage).slice(0, 1500),
      markdown: true,
    })
  }

  if (sizeMonitoringError) {
    sections.push({
      title: 'หมายเหตุ Size Monitoring',
      text: `ไม่สามารถประมวลผล Size Monitoring ได้: ${escapeMarkdown(sizeMonitoringError)}`,
      markdown: true,
    })
  }

  const payload = {
    '@type': 'MessageCard',
    '@context': 'https://schema.org/extensions',
    summary: title,
    themeColor: isFailed ? 'D13438' : isPartial || alerts.length || scanHistory.some((item) => (item.alerts || []).length) ? 'FFB900' : '107C10',
    title,
    sections,
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const responseText = await response.text().catch(() => '')
    if (!response.ok) {
      throw new Error(`Teams webhook returned HTTP ${response.status}: ${responseText.slice(0, 300)}`)
    }

    return { sent: true }
  } finally {
    clearTimeout(timeout)
  }
}

module.exports = {
  sendScanNotification,
  formatBytes,
  formatThailandDate,
}
