import { useMemo, useState } from 'react'
import { BarChart3, CalendarDays, Cloud, HardDrive, Info } from 'lucide-react'
import { useLanguage } from '../i18n/language-context'
import { parseApiDate } from '../utils/dateTime'
import '../daily-dashboard-chart.css'


function dateKey(value) {
  const date = value instanceof Date ? value : parseApiDate(value)
  if (!date) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((item) => item.type === type)?.value || ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

function dateLabel(key, locale, options = {}) {
  const [year, month, day] = key.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(locale, options)
}

function sourceLabel(record) {
  return record.source || record.sourceName || record.sourceId || 'Unknown source'
}

const SOURCE_COLORS = ['#2563eb', '#38bdf8', '#16a34a', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b', '#0d9488']

export default function DailyBackupChart({ records = [], loading = false, error = '' }) {
  const { language, t, formatNumber, formatDate } = useLanguage()
  const locale = language === 'th' ? 'th-TH' : 'en-GB'
  const number = (value) => formatNumber(Number(value || 0))
  const [range, setRange] = useState(14)
  const [selectedDate, setSelectedDate] = useState('')
  const [selectedSource, setSelectedSource] = useState('ALL')

  const dailyData = useMemo(() => {
    // Count only the latest scan for each source on each day, avoiding duplicate totals.
    const latest = new Map()
    records.forEach((record) => {
      const day = dateKey(record.startedAt)
      if (!day) return
      const source = record.sourceId || record.source || 'unknown'
      const key = `${day}:${source}`
      const previous = latest.get(key)
      if (!previous || parseApiDate(record.startedAt) > parseApiDate(previous.startedAt)) latest.set(key, record)
    })

    const grouped = new Map()
    const sourceMap = new Map()
    latest.forEach((record) => {
      const day = dateKey(record.startedAt)
      const sourceId = record.sourceId || record.source || 'unknown'
      sourceMap.set(sourceId, { id: sourceId, label: sourceLabel(record) })
      if (!grouped.has(day)) grouped.set(day, [])
      grouped.get(day).push(record)
    })
    const sourceSeries = Array.from(sourceMap.values()).map((source, index) => ({ ...source, color: SOURCE_COLORS[index % SOURCE_COLORS.length] }))

    const end = new Date()
    end.setHours(0, 0, 0, 0)
    const start = new Date(end)
    start.setDate(start.getDate() - range + 1)

    return Array.from({ length: range }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      const key = dateKey(date)
      const dayRecords = grouped.get(key) || []
      // Dashboard totals count only the latest successful attempt per source/day.
      // Failed latest attempts remain visible in the day details but add no files.
      const successfulDayRecords = dayRecords.filter((item) => item.result === 'Success')
      const values = sourceSeries.map((source) => ({
        ...source,
        count: successfulDayRecords.filter((item) => (item.sourceId || item.source) === source.id).reduce((sum, item) => sum + Number(item.totalFiles || 0), 0),
      }))
      return { key, label: dateLabel(key, locale, { day: 'numeric', month: 'short' }), values, total: values.reduce((sum, item) => sum + item.count, 0), records: dayRecords }
    })
  }, [records, range, locale])

  const visibleDailyData = useMemo(() => dailyData.map((day) => {
    const values = selectedSource === 'ALL'
      ? day.values
      : day.values.filter((item) => item.id === selectedSource)
    const records = selectedSource === 'ALL'
      ? day.records
      : day.records.filter((record) => String(record.sourceId || record.source || 'unknown') === selectedSource)
    return {
      ...day,
      values,
      records,
      total: values.reduce((sum, item) => sum + item.count, 0),
    }
  }), [dailyData, selectedSource])
  const maxValue = Math.max(1, ...visibleDailyData.map((day) => day.total))
  const selectedDay = visibleDailyData.find((day) => day.key === selectedDate)
  const periodTotal = visibleDailyData.reduce((sum, day) => sum + day.total, 0)
  const daysWithScans = visibleDailyData.filter((day) => day.records.some((record) => record.result === 'Success')).length
  const sourceOptions = Array.from(new Map(
    records.map((record) => {
      const id = String(record.sourceId || record.source || 'unknown')
      return [id, { id, label: sourceLabel(record) }]
    })
  ).values())

  return (
    <section className="dashboard-panel daily-backup-chart">
      <div className="panel-heading daily-chart-heading">
        <div>
          <div className="daily-chart-title"><span className="daily-chart-icon"><BarChart3 size={19} /></span><h2>{t('Daily Backup Overview')}</h2></div>
          <p>{t('Daily file count from the latest scan of each active source.')}</p>
        </div>
        <div className="daily-chart-controls">
          <label className="daily-chart-source-filter">
            <span>{t('Backup Source')}</span>
            <select aria-label={t('Filter by backup source')} value={selectedSource} onChange={(event) => { setSelectedSource(event.target.value); setSelectedDate('') }}>
              <option value="ALL">{t('All backup sources')}</option>
              {sourceOptions.map((source) => <option key={source.id} value={source.id}>{t(source.label)}</option>)}
            </select>
          </label>
          <label className="daily-chart-range"><CalendarDays size={15} /><select aria-label={t('Chart date range')} value={range} onChange={(event) => { setRange(Number(event.target.value)); setSelectedDate('') }}><option value={7}>{t('Last 7 days')}</option><option value={14}>{t('Last 14 days')}</option><option value={30}>{t('Last 30 days')}</option></select></label>
        </div>
      </div>

      <div className="daily-chart-summary">
        <div><span>{t('Total files in period')}</span><strong>{number(periodTotal)}</strong></div>
        <div><span>{t('Days with scan records')}</span><strong>{number(daysWithScans)} / {range}</strong></div>
      </div>

      {loading ? <div className="daily-chart-message">{t('Loading daily backup data...')}</div> : error ? <div className="daily-chart-message is-error">{t('Unable to load daily backup data:')} {error}</div> : records.length === 0 ? <div className="daily-chart-message"><Info size={18} /> {t('No scan history is available yet.')}</div> : <>
        <div className="daily-chart-legend">{sourceOptions.filter((source) => selectedSource === 'ALL' || source.id === selectedSource).map((source) => { const series = dailyData.flatMap((day) => day.values).find((item) => item.id === source.id); return <span key={source.id}><i className="legend-dot" style={{ background: series?.color || SOURCE_COLORS[0] }} /> {t(source.label)}</span> })}<span className="daily-chart-hint">{t("Select a bar to view that day's details")}</span></div>
        <div className="daily-chart-scroll"><div className="daily-chart-bars" style={{ minWidth: range === 30 ? '760px' : '100%', gridTemplateColumns: `repeat(${range}, minmax(28px, 1fr))` }}>
          {visibleDailyData.map((day) => {
            const stackedHeight = (day.total / maxValue) * 150
            const selected = selectedDate === day.key
            return <button type="button" key={day.key} className={`daily-chart-column ${selected ? 'is-selected' : ''} ${day.total === 0 ? 'is-empty' : ''}`} onClick={() => setSelectedDate(selected ? '' : day.key)} aria-label={`${dateLabel(day.key, locale)}: ${number(day.total)} ${t('files')}`} title={`${dateLabel(day.key, locale)} · ${number(day.total)} ${t('files')}`}>
              <span className="daily-chart-value">{day.total ? number(day.total) : ''}</span>
              <span className="daily-chart-bar-area"><span className="daily-chart-stack" style={{ height: `${stackedHeight}px`, display: 'flex', flexDirection: 'column-reverse' }}>{day.values.map((source) => source.count > 0 ? <span key={source.id} className="daily-chart-bar" style={{ height: `${(source.count / maxValue) * 150}px`, background: source.color }} /> : null)}</span></span>
              <span className="daily-chart-date">{day.label}</span><span className="daily-chart-scan-dot" data-has-scan={day.records.length > 0} />
            </button>
          })}
        </div></div>
        {selectedDay && <div className="daily-chart-details">
          <div className="daily-chart-details-heading"><div><span>{t('Selected date')}</span><strong>{dateLabel(selectedDay.key, locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</strong></div><button type="button" onClick={() => setSelectedDate('')}>{t('Close')}</button></div>
          {selectedDay.records.length === 0 ? <p className="daily-chart-no-record">{t('No backup scan was recorded on this date.')}</p> : <div className="daily-chart-detail-list">{selectedDay.records.map((record) => {
            const cloud = record.storageType === 'ONEDRIVE' || record.sourceId === 'CLOUD'
            const SourceIcon = cloud ? Cloud : HardDrive
            return <div className="daily-chart-detail-row" key={`${record.scanResultId || record.id}-${record.sourceId}`}>
              <span className={`daily-chart-source-icon ${cloud ? 'cloud' : 'disk'}`}><SourceIcon size={17} /></span>
              <div className="daily-chart-detail-source"><strong>{t(sourceLabel(record))}</strong><span>{record.startedAt ? formatDate(record.startedAt, { hour: '2-digit', minute: '2-digit' }) : '—'} · {t('Scan')} #{record.scanId ?? '—'}</span></div>
              <div className="daily-chart-detail-count"><strong>{number(record.totalFiles)}</strong><span>{t('files')}</span></div>
              <span className={`daily-chart-result ${String(record.result || 'Running').toLowerCase()}`}>{t(record.result || 'Running')}</span>
            </div>
          })}</div>}
        </div>}
      </>}
      <div className="daily-chart-footnote">{t('Daily totals use the latest completed scan per source on each date. Only successful scans contribute to file totals; failed attempts remain visible in the details.')}</div>
    </section>
  )
}
