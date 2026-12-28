import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { translations } from './translations'
import { LanguageContext } from './language-context'
import { parseApiDate } from '../utils/dateTime'

const LANGUAGE_STORAGE_KEY = 'backupGuard.language'
const localeByLanguage = {
  th: 'th-TH',
  en: 'en-GB',
}
function getInitialLanguage() {
  try {
    const savedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
    return savedLanguage === 'en' || savedLanguage === 'th'
      ? savedLanguage
      : 'th'
  } catch (error) {
    console.error('Unable to read the saved language preference.', error)
    return 'th'
  }
}

function translateDynamicText(value, language) {
  if (language !== 'th') return value

  const patterns = [
    [/^(\d[\d,]*) Registered Sources$/, '$1 แหล่งที่ลงทะเบียน'],
    [/^(\d[\d,]*) Records$/, '$1 รายการ'],
    [/^(\d[\d,]*) Schedules$/, '$1 กำหนดการ'],
    [/^(\d[\d,]*) Reports$/, '$1 รายงาน'],
    [/^(\d[\d,]*) alerts$/, '$1 การแจ้งเตือน'],
    [/^(\d[\d,]*) alerts?$/, '$1 การแจ้งเตือน'],
    [/^Showing (\d[\d,]*) of (\d[\d,]*) files$/, 'แสดงไฟล์ $1 จาก $2 รายการ'],
    [/^Showing (\d[\d,]*) of (\d[\d,]*) records$/, 'แสดงรายการ $1 จาก $2 รายการ'],
    [/^Showing (\d[\d,]*) of (\d[\d,]*) database records$/, 'แสดงรายการจากฐานข้อมูล $1 จาก $2 รายการ'],
    [/^Showing (\d[\d,]*) of (\d[\d,]*) loaded checks$/, 'แสดงผลตรวจสอบที่โหลดแล้ว $1 จาก $2 รายการ'],
    [/^Backup Files \((\d[\d,]*)\)$/, 'ไฟล์สำรอง ($1)'],
    [/^Total size: (.+)$/, 'ขนาดรวม: $1'],
    [/^Configure (.+)$/, 'ตั้งค่า $1'],
    [/^(\d+(?:\.\d+)?%?) vs the previous day$/, '$1 เทียบกับวันก่อนหน้า'],
    [/^(\d+(?:\.\d+)?%?) vs the 7-day average$/, '$1 เทียบกับค่าเฉลี่ย 7 วัน'],
    [/^Last Data Scan could not be loaded: (.+)$/, 'ไม่สามารถโหลดเวลาสแกนข้อมูลล่าสุดได้: $1'],
    [/^Download is unavailable for (.+): the Backend API provides file metadata only\.$/, 'ไม่สามารถดาวน์โหลด $1 ได้: Backend API ให้บริการเฉพาะข้อมูลเมตาของไฟล์'],
    [/^HTTP Error (\d+)$/, 'ข้อผิดพลาด HTTP $1'],
    [/^Server returned (\d+)$/, 'เซิร์ฟเวอร์ตอบกลับสถานะ $1'],
    [/^(\d+)\/7 scan days used \(minimum 3\)$/, '$1/7 วันที่ใช้คำนวณ (ขั้นต่ำ 3 วัน)'],
  ]

  for (const [pattern, replacement] of patterns) {
    if (pattern.test(value)) {
      return value.replace(pattern, replacement)
    }
  }

  return value
}

function createTextTranslator(language) {
  const dictionary = translations[language] || {}

  return (value) => {
    if (typeof value !== 'string' || value.length === 0) return value

    const leading = value.match(/^\s*/)?.[0] || ''
    const trailing = value.match(/\s*$/)?.[0] || ''
    const content = value.slice(leading.length, value.length - trailing.length)
    const translated =
      dictionary[content] || translateDynamicText(content, language)

    return `${leading}${translated}${trailing}`
  }
}

function translateReactNode(node, translateText) {
  return Children.map(node, (child) => {
    if (typeof child === 'string') {
      return translateText(child)
    }

    if (!isValidElement(child)) {
      return child
    }

    const props = {}
    for (const attribute of ['aria-label', 'aria-description', 'placeholder', 'title', 'alt']) {
      if (typeof child.props[attribute] === 'string') {
        props[attribute] = translateText(child.props[attribute])
      }
    }

    const isNativeElement = typeof child.type === 'string'
    if (!isNativeElement && child.type !== Symbol.for('react.fragment')) {
      return cloneElement(child, props)
    }

    const originalChildren = child.props.children
    if (
      isNativeElement &&
      child.type === 'option' &&
      child.props.value === undefined &&
      typeof originalChildren === 'string'
    ) {
      props.value = originalChildren.trim()
    }

    props.children = translateReactNode(originalChildren, translateText)
    return cloneElement(child, props)
  })
}

export function LanguageProvider({ children }) {
  const [language, setLanguage] = useState(getInitialLanguage)
  const locale = localeByLanguage[language]
  const translateText = useMemo(
    () => createTextTranslator(language),
    [language]
  )

  useEffect(() => {
    document.documentElement.lang = language
  }, [language])

  const changeLanguage = useCallback((nextLanguage) => {
    if (nextLanguage !== 'th' && nextLanguage !== 'en') {
      throw new Error(`Unsupported language: ${nextLanguage}`)
    }

    setLanguage(nextLanguage)
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage)
    } catch (error) {
      console.error('Unable to save the language preference.', error)
    }
  }, [])

  const t = useCallback(
    (value) => translateText(value),
    [translateText]
  )
  const localizeTree = useCallback(
    (node) => translateReactNode(node, translateText),
    [translateText]
  )
  const formatNumber = useCallback(
    (value, options = {}) => {
      const number = Number(value)
      return Number.isFinite(number)
        ? new Intl.NumberFormat(locale, options).format(number)
        : '—'
    },
    [locale]
  )
  const formatDate = useCallback(
    (value, options = {}) => {
      if (!value) return '—'

      // Date-only strings are calendar dates, not UTC timestamps.
      let date
      if (value instanceof Date) {
        date = value
      } else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const [year, month, day] = value.split('-').map(Number)
        date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
      } else {
        date = parseApiDate(value)
      }

      if (!date || Number.isNaN(date.getTime())) return String(value)

      const dateOptions = options.dateStyle || options.timeStyle
        ? {}
        : {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }

      return new Intl.DateTimeFormat(locale, {
        ...dateOptions,
        ...options,
        timeZone: 'Asia/Bangkok',
      }).format(date)
    },
    [locale]
  )
  const formatBytes = useCallback(
    (value) => {
      if (value === null || value === undefined || value === '') return '—'
      const bytes = Number(value)
      if (!Number.isFinite(bytes)) return '—'
      if (bytes < 1024) return `${formatNumber(bytes)} B`

      const units = ['KB', 'MB', 'GB', 'TB', 'PB']
      let converted = bytes
      let unitIndex = -1
      do {
        converted /= 1024
        unitIndex += 1
      } while (converted >= 1024 && unitIndex < units.length - 1)

      return `${formatNumber(converted, {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })} ${units[unitIndex]}`
    },
    [formatNumber]
  )
  const formatPercent = useCallback(
    (value, options = {}) => {
      if (value === null || value === undefined || value === '') return '—'
      const percent = Number(value)
      if (!Number.isFinite(percent)) return '—'

      const formatted = formatNumber(percent, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        ...options,
      })
      return `${percent > 0 ? '+' : ''}${formatted}%`
    },
    [formatNumber]
  )

  const value = useMemo(
    () => ({
      language,
      locale,
      changeLanguage,
      t,
      localizeTree,
      formatNumber,
      formatDate,
      formatBytes,
      formatPercent,
    }),
    [
      language,
      locale,
      changeLanguage,
      t,
      localizeTree,
      formatNumber,
      formatDate,
      formatBytes,
      formatPercent,
    ]
  )

  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  )
}
