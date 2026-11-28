import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import Papa from 'papaparse'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import './App.css'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8001').replace(/\/$/, '')
const TEMPERATURE = Array.from({ length: 9 }, (_, i) => `T${i + 1}`)
const HUMIDITY = Array.from({ length: 9 }, (_, i) => `RH_${i + 1}`)
const WEATHER = ['T_out', 'Press_mm_hg', 'RH_out', 'Windspeed', 'Visibility', 'Tdewpoint']
const NUMERIC_FIELDS = [...TEMPERATURE, ...HUMIDITY, ...WEATHER]
const RAW_FIELDS = ['date', ...NUMERIC_FIELDS]

const EXAMPLE: Record<string, string | number | null> = {
  date: '2016-05-08 12:00:00',
  ...Object.fromEntries(TEMPERATURE.map((name) => [name, 21])),
  ...Object.fromEntries(HUMIDITY.map((name) => [name, 45])),
  T_out: 15,
  Press_mm_hg: 755,
  RH_out: 65,
  Windspeed: 3,
  Visibility: 40,
  Tdewpoint: 8,
}

type Page = 'predict' | 'csv' | 'model' | 'data'
type ApiInfo = {
  model: string
  model_version: string
  fit_data: string
  target: string
  unit: string
  raw_features: string[]
  model_features: string[]
  validation_metrics: Record<string, number>
  test_metrics: Record<string, number>
  created_at_utc?: string
}
type Reports = {
  model: ApiInfo
  validation_ranking: Array<Record<string, string>>
  test_metrics: Array<Record<string, string>>
  split_summary: Array<Record<string, string>>
  feature_importance: Array<Record<string, string>>
  dataset: Record<string, unknown>
}

type RequestOptions = {
  signal?: AbortSignal
  onConnectionChange?: (connected: boolean) => void
  timeoutMs?: number
  retries?: number
}

class ApiRequestError extends Error {
  retryable: boolean

  constructor(message: string, retryable: boolean) {
    super(message)
    this.name = 'ApiRequestError'
    this.retryable = retryable
  }
}

async function apiRequest<T = unknown>(path: string, payload?: unknown, options: RequestOptions = {}): Promise<T> {
  const { signal, onConnectionChange, timeoutMs = 15000, retries = 2 } = options
  let lastError: Error = new Error('Không thể kết nối API.')

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (signal?.aborted) throw new DOMException('Yêu cầu đã bị hủy.', 'AbortError')
    const controller = new AbortController()
    let timedOut = false
    const abortFromParent = () => controller.abort()
    signal?.addEventListener('abort', abortFromParent, { once: true })
    const timeout = window.setTimeout(() => {
      timedOut = true
      controller.abort()
    }, timeoutMs)

    try {
      const response = await fetch(`${API_BASE}${path}`, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: payload === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        signal: controller.signal,
      })
      const data: unknown = await response.json().catch(() => null)
      onConnectionChange?.(true)
      if (!response.ok) {
        const detail = isRecord(data) ? data.detail : undefined
        const message = Array.isArray(detail)
          ? detail.map((item) => isRecord(item) ? `${String(item.loc ?? '')}: ${String(item.msg ?? '')}` : String(item)).join('; ')
          : typeof detail === 'string'
            ? detail
            : 'API từ chối dữ liệu.'
        throw new ApiRequestError(`HTTP ${response.status}: ${message}`, [500, 502, 503, 504].includes(response.status))
      }
      return data as T
    } catch (error) {
      if (signal?.aborted) throw new DOMException('Yêu cầu đã bị hủy.', 'AbortError')
      if (timedOut) {
        lastError = new ApiRequestError(`API không phản hồi trong ${Math.round(timeoutMs / 1000)} giây.`, true)
      } else if (error instanceof ApiRequestError) {
        lastError = error
      } else {
        lastError = new ApiRequestError(error instanceof Error ? error.message : 'Không thể kết nối API.', true)
      }

      const retryable = lastError instanceof ApiRequestError && lastError.retryable
      if (!retryable || attempt === retries) {
        if (!(error instanceof ApiRequestError)) onConnectionChange?.(false)
        throw lastError
      }
      await new Promise((resolve) => window.setTimeout(resolve, 300 * (attempt + 1)))
    } finally {
      window.clearTimeout(timeout)
      signal?.removeEventListener('abort', abortFromParent)
    }
  }

  throw lastError
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isRecord(value) && Object.values(value).every((item) => typeof item === 'string')
}

function isApiInfo(value: unknown): value is ApiInfo {
  return isRecord(value)
    && typeof value.model === 'string'
    && value.model.length > 0
    && typeof value.model_version === 'string'
    && typeof value.fit_data === 'string'
    && typeof value.target === 'string'
    && typeof value.unit === 'string'
    && Array.isArray(value.raw_features)
    && Array.isArray(value.model_features)
    && isRecord(value.validation_metrics)
    && isRecord(value.test_metrics)
}

function validateLocalDateTime(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(value)
  if (!match) return false
  const [, yearText, monthText, dayText, hourText, minuteText, secondText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const hour = Number(hourText)
  const minute = Number(minuteText)
  const second = Number(secondText)
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return year >= 1678 && year <= 2261
    && month >= 1 && month <= 12
    && day >= 1 && day <= daysInMonth[month - 1]
    && hour <= 23 && minute <= 59 && second <= 59
}

function normalizeLocalDateTime(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?$/.exec(value)
  if (!match) throw new Error('Ngày giờ không hợp lệ.')
  const normalized = `${match[1]} ${match[2]}:${match[3] ?? '00'}`
  if (!validateLocalDateTime(normalized)) throw new Error('Ngày giờ không hợp lệ.')
  return normalized
}

function displayNumber(value: unknown, maximumFractionDigits = 4): string {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN
  return Number.isFinite(number)
    ? number.toLocaleString('vi-VN', { maximumFractionDigits })
    : String(value ?? '')
}

function validateSinglePrediction(value: unknown): asserts value is {
  prediction_wh: number
  model: string
  model_version: string
  target?: string
  unit?: string
} {
  if (!isRecord(value)) {
    throw new Error('API trả về kết quả dự đoán không hợp lệ hoặc sai mô hình.')
  }
  if (typeof value.model_version !== 'string' || value.model_version.trim() === '') {
    throw new Error('Không xác nhận được phiên bản mô hình: API không trả về model_version.')
  }
  if (typeof value.prediction_wh !== 'number' || !Number.isFinite(value.prediction_wh)
    || typeof value.model !== 'string' || value.model.length === 0) {
    throw new Error('API trả về kết quả dự đoán không hợp lệ hoặc sai mô hình.')
  }
}

function validateBatchPrediction(value: unknown, expectedCount: number): {
  predictions_wh: number[]
  model: string
  model_version: string
} {
  if (!isRecord(value)) {
    throw new Error('API trả về số lượng hoặc giá trị dự đoán không khớp với lô CSV đã gửi.')
  }
  if (typeof value.model_version !== 'string' || value.model_version.trim() === '') {
    throw new Error('Không xác nhận được phiên bản mô hình: API không trả về model_version.')
  }
  if (value.count !== expectedCount
    || !Array.isArray(value.predictions_wh)
    || value.predictions_wh.length !== expectedCount
    || !value.predictions_wh.every((prediction) => typeof prediction === 'number' && Number.isFinite(prediction))
    || typeof value.model !== 'string'
    || value.model.length === 0) {
    throw new Error('API trả về số lượng, giá trị dự đoán hoặc mô hình không khớp với lô CSV đã gửi.')
  }
  return {
    predictions_wh: value.predictions_wh,
    model: value.model,
    model_version: value.model_version,
  }
}

function csvNumberOrNull(value: unknown): number | null {
  if (value == null) return null
  const text = String(value).trim()
  if (text === '') return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

const fieldLabel = (name: string) => {
  if (name.startsWith('RH_')) return `${name} (%)`
  if (name.startsWith('T')) return `${name} (°C)`
  if (name === 'Press_mm_hg') return 'Áp suất (mmHg)'
  if (name === 'RH_out') return 'Độ ẩm ngoài trời (%)'
  if (name === 'Windspeed') return 'Tốc độ gió (m/s)'
  if (name === 'Visibility') return 'Tầm nhìn (km)'
  if (name === 'Tdewpoint') return 'Điểm sương (°C)'
  return name
}

function App() {
  const [page, setPage] = useState<Page>('predict')
  const [apiStatus, setApiStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const [apiInfo, setApiInfo] = useState<ApiInfo | null>(null)
  const [reports, setReports] = useState<Reports | null>(null)
  const [apiError, setApiError] = useState('')
  const [reportsError, setReportsError] = useState('')
  const [reportsLoading, setReportsLoading] = useState(false)
  const [reportsAttempt, setReportsAttempt] = useState(0)
  const pageRef = useRef<Page>('predict')
  const checkRequestRef = useRef<AbortController | null>(null)

  const checkApi = async () => {
    checkRequestRef.current?.abort()
    const controller = new AbortController()
    checkRequestRef.current = controller
    setApiStatus('loading')
    setApiError('')
    try {
      const requestOptions = { signal: controller.signal, onConnectionChange: (connected: boolean) => {
        setApiStatus(connected ? 'ok' : 'error')
      } }
      const health: unknown = await apiRequest('/health', undefined, requestOptions)
      if (!isRecord(health) || health.status !== 'ok' || health.model_loaded !== true) {
        throw new Error('API chưa sẵn sàng hoặc chưa nạp mô hình.')
      }
      const info: unknown = await apiRequest('/model-info', undefined, requestOptions)
      if (!isApiInfo(info)) throw new Error('API trả về metadata mô hình không hợp lệ.')
      if (controller.signal.aborted) return
      setApiInfo(info)
      setApiStatus('ok')
    } catch (error) {
      if (controller.signal.aborted) return
      setApiStatus('error')
      setApiError(error instanceof Error ? error.message : 'Không kết nối được API.')
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void checkApi() }, 0)
    return () => {
      window.clearTimeout(timer)
      checkRequestRef.current?.abort()
    }
  }, [])

  useEffect(() => {
    if ((page !== 'model' && page !== 'data') || reports) return
    const controller = new AbortController()
    apiRequest<unknown>('/reports/summary', undefined, {
      signal: controller.signal,
      onConnectionChange: (connected) => {
        setApiStatus(connected ? 'ok' : 'error')
        setApiError(connected ? '' : 'API mất kết nối hoặc yêu cầu đã hết thời gian chờ.')
      },
    }).then((data) => {
      if (controller.signal.aborted || pageRef.current !== page) return
      if (!isRecord(data) || !isApiInfo(data.model)
        || !Array.isArray(data.validation_ranking)
        || !data.validation_ranking.every(isStringRecord)
        || !Array.isArray(data.test_metrics)
        || !data.test_metrics.every(isStringRecord)
        || !Array.isArray(data.split_summary)
        || !data.split_summary.every(isStringRecord)
        || !Array.isArray(data.feature_importance)
        || !data.feature_importance.every(isStringRecord)
        || !isRecord(data.dataset)) {
        throw new Error('API trả về báo cáo không đúng định dạng.')
      }
      setReports({
        model: data.model,
        validation_ranking: data.validation_ranking,
        test_metrics: data.test_metrics,
        split_summary: data.split_summary,
        feature_importance: data.feature_importance,
        dataset: data.dataset,
      })
    }).catch((error: unknown) => {
      if (controller.signal.aborted || pageRef.current !== page) return
      setReportsError(error instanceof Error ? error.message : 'Không tải được báo cáo.')
    }).finally(() => {
      if (!controller.signal.aborted && pageRef.current === page) setReportsLoading(false)
    })
    return () => controller.abort()
  }, [page, reports, reportsAttempt])

  const navigate = (nextPage: Page) => {
    if (pageRef.current !== nextPage) {
      setReportsLoading(nextPage === 'model' || nextPage === 'data' ? !reports : false)
      setReportsError('')
    }
    pageRef.current = nextPage
    setPage(nextPage)
  }
  const handleConnectionChange = (status: 'loading' | 'ok' | 'error') => {
    setApiStatus(status)
    setApiError(status === 'error' ? 'API mất kết nối hoặc yêu cầu đã hết thời gian chờ.' : '')
  }
  const retryReports = () => {
    setReportsLoading(true)
    setReportsError('')
    setReportsAttempt((attempt) => attempt + 1)
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => navigate('predict')} aria-label="Trang dự đoán">
          <span className="brand-mark">SE</span>
          <span><strong>SmartEnergy</strong><small>AI</small></span>
        </button>
        <nav aria-label="Điều hướng chính">
          {([
            ['predict', 'Dự đoán'],
            ['csv', 'Dự đoán CSV'],
            ['model', 'Mô hình'],
            ['data', 'Dữ liệu'],
          ] as [Page, string][]).map(([key, label]) => (
            <button key={key} className={page === key ? 'nav-link active' : 'nav-link'} onClick={() => navigate(key)}>
              {label}
            </button>
          ))}
        </nav>
        <div className={`api-pill ${apiStatus}`}>
          <span />
          {apiStatus === 'loading' ? 'Đang kiểm tra API' : apiStatus === 'ok' ? 'API đã kết nối' : 'Mất kết nối API'}
        </div>
      </header>

      <main>
        {apiStatus === 'error' && (
          <div className="offline-banner">
            <div><strong>Không kết nối được API</strong><p>{apiError}</p></div>
            <button className="secondary-button" onClick={checkApi}>Thử lại</button>
          </div>
        )}
        <div hidden={page !== 'predict'}><PredictionPage active={page === 'predict'} activePageRef={pageRef} apiReady={apiStatus === 'ok'} onConnectionChange={handleConnectionChange} /></div>
        <div hidden={page !== 'csv'}><CsvPage active={page === 'csv'} activePageRef={pageRef} apiReady={apiStatus === 'ok'} onConnectionChange={handleConnectionChange} /></div>
        <div hidden={page !== 'model'}><ModelPage reports={reports} apiInfo={apiInfo} loading={reportsLoading} error={reportsError} onRetry={retryReports} /></div>
        <div hidden={page !== 'data'}><DataPage reports={reports} apiInfo={apiInfo} loading={reportsLoading} error={reportsError} onRetry={retryReports} /></div>
      </main>
    </div>
  )
}

function PredictionPage({ active, activePageRef, apiReady, onConnectionChange }: {
  active: boolean
  activePageRef: { current: Page }
  apiReady: boolean
  onConnectionChange: (status: 'loading' | 'ok' | 'error') => void
}) {
  const [form, setForm] = useState<Record<string, string | number | null>>(EXAMPLE)
  const [missing, setMissing] = useState<string[]>([])
  const [dirty, setDirty] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<{
    response: { prediction_wh: number; model: string; model_version: string }
    input: Record<string, unknown>
    sentAt: string
  } | null>(null)
  const requestIdRef = useRef(0)
  const editRevisionRef = useRef(0)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const pageController = new AbortController()
    const cancelRequest = () => {
      requestIdRef.current++
      controllerRef.current?.abort()
      controllerRef.current = null
      setLoading(false)
    }
    pageController.signal.addEventListener('abort', cancelRequest, { once: true })
    if (!active) pageController.abort()
    return () => pageController.abort()
  }, [active])
  const requestLoading = loading && active

  const updateField = (name: string, value: string) => {
    setForm((current) => ({ ...current, [name]: value === '' ? null : Number(value) }))
    editRevisionRef.current++
    setDirty(true)
  }

  const fillSample = () => {
    setForm({ ...EXAMPLE })
    setMissing([])
    editRevisionRef.current++
    setDirty(true)
  }

  const predict = async () => {
    if (!apiReady) return
    let normalizedDate: string
    try {
      normalizedDate = normalizeLocalDateTime(String(form.date ?? ''))
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Ngày giờ không hợp lệ.')
      return
    }
    const revisionAtSubmit = editRevisionRef.current
    const requestId = ++requestIdRef.current
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setLoading(true)
    setError('')
    try {
      const payload: Record<string, unknown> = { date: normalizedDate }
      NUMERIC_FIELDS.forEach((name) => {
        payload[name] = missing.includes(name) ? null : form[name]
      })
      const response: unknown = await apiRequest('/predict', payload, {
        signal: controller.signal,
        onConnectionChange: (connected) => onConnectionChange(connected ? 'ok' : 'error'),
      })
      if (requestId !== requestIdRef.current || !active || activePageRef.current !== 'predict') return
      validateSinglePrediction(response)
      setResult({ response, input: payload, sentAt: new Date().toLocaleString('vi-VN') })
      setDirty(editRevisionRef.current !== revisionAtSubmit)
    } catch (error) {
      if (requestId === requestIdRef.current && activePageRef.current === 'predict'
        && !(error instanceof DOMException && error.name === 'AbortError')) {
        setError(error instanceof Error ? error.message : 'Dự đoán thất bại.')
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }

  const downloadJson = () => {
    if (!result) return
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' })
    downloadBlob(blob, 'smartenergy_prediction.json')
  }

  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">ƯỚC LƯỢNG ĐIỆN NĂNG</p>
          <h1>Dự đoán điện năng</h1>
          <p>Nhập cảm biến cùng thời điểm để ước lượng theo khoảng ghi nhận 10 phút.</p>
        </div>
        <button className="secondary-button" onClick={fillSample}>Điền dữ liệu mẫu</button>
      </div>

      <div className="prediction-layout">
        <section className="panel form-panel">
          <div className="field-group full">
            <label htmlFor="date">Ngày và giờ ghi nhận</label>
            <input id="date" type="datetime-local" value={String(form.date).replace(' ', 'T')}
                step="1"
                onChange={(event) => {
                  setForm((current) => ({ ...current, date: event.target.value }))
                  editRevisionRef.current++
                  setDirty(true)
                }} />
          </div>

          <FieldGroup title="Nhiệt độ T1–T9" fields={TEMPERATURE} form={form} missing={missing} onChange={updateField} />
          <FieldGroup title="Độ ẩm RH_1–RH_9" fields={HUMIDITY} form={form} missing={missing} onChange={updateField} />
          <FieldGroup title="Thời tiết bên ngoài" fields={WEATHER} form={form} missing={missing} onChange={updateField} />

          <div className="missing-box">
            <label htmlFor="missing">Cảm biến thiếu giá trị</label>
            <select id="missing" multiple value={missing} onChange={(event) => {
              setMissing(Array.from(event.currentTarget.selectedOptions, (option) => option.value))
              editRevisionRef.current++
              setDirty(true)
            }}>
              {NUMERIC_FIELDS.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <small>Giữ Ctrl để chọn nhiều. Giá trị được chọn sẽ gửi là null.</small>
          </div>

          {error && <div className="error-box" role="alert">{error}</div>}
          <button className="primary-button wide" onClick={predict} disabled={!apiReady || requestLoading}>
            {requestLoading ? 'Đang dự đoán…' : 'Dự đoán điện năng'}
          </button>
        </section>

        <aside className="result-column">
          <section className={`panel result-card ${dirty ? 'stale' : ''}`}>
            <div className="result-head">
              <span>Kết quả gần nhất</span>
              {dirty && result && <span className="stale-label">Chưa gửi dữ liệu mới</span>}
            </div>
            {result ? (
              <>
                <div className="prediction-value">{displayNumber(result.response.prediction_wh)}<small>Wh</small></div>
                <p className="kwh">{displayNumber(result.response.prediction_wh / 1000, 6)} kWh / khoảng 10 phút</p>
                <div className="result-meta">
                  <div><span>Mô hình</span><strong>{result.response.model}</strong></div>
                  <div><span>Phiên bản mô hình</span><strong>{result.response.model_version}</strong></div>
                  <div><span>Thời điểm dữ liệu</span><strong>{String(result.input.date)}</strong></div>
                  <div><span>Đã gửi lúc</span><strong>{result.sentAt}</strong></div>
                </div>
                {dirty && <p className="dirty-note">Kết quả phía trên thuộc lần gửi trước. Dữ liệu đang chỉnh chưa được dự đoán.</p>}
                <details className="submitted-inputs">
                  <summary>Xem đầu vào đã gửi</summary>
                  <DataTable rows={[result.input]} headers={RAW_FIELDS} />
                </details>
                <button className="secondary-button wide" onClick={downloadJson}>Tải JSON</button>
              </>
            ) : (
              <div className="empty-result">
                <div className="house-icon">⌂</div>
                <strong>Chưa có kết quả</strong>
                <p>Bấm “Dự đoán điện năng” để xem kết quả.</p>
              </div>
            )}
          </section>
          <section className="panel explainer">
            <strong>Cách đọc kết quả</strong>
            <p>Ước lượng điện năng từ cảm biến cùng thời điểm. Mô hình hiện hạn chế ở các đỉnh tiêu thụ cao.</p>
          </section>
        </aside>
      </div>
    </div>
  )
}

function FieldGroup({ title, fields, form, missing, onChange }: {
  title: string
  fields: string[]
  form: Record<string, string | number | null>
  missing: string[]
  onChange: (name: string, value: string) => void
}) {
  return (
    <fieldset className="field-group">
      <legend>{title}</legend>
      <div className="field-grid">
        {fields.map((name) => (
          <label key={name}>
            <span>{fieldLabel(name)}</span>
            <input type="number" step="0.01" disabled={missing.includes(name)}
              value={typeof form[name] === 'number' ? String(form[name]) : ''}
              onChange={(event) => onChange(name, event.target.value)} />
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function CsvPage({ active, activePageRef, apiReady, onConnectionChange }: {
  active: boolean
  activePageRef: { current: Page }
  apiReady: boolean
  onConnectionChange: (status: 'loading' | 'ok' | 'error') => void
}) {
  const [rows, setRows] = useState<Record<string, string>[]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [results, setResults] = useState<Record<string, unknown>[] | null>(null)
  const [submittedRows, setSubmittedRows] = useState<Record<string, unknown>[]>([])
  const [fileName, setFileName] = useState('')
  const fileRevisionRef = useRef(0)
  const requestIdRef = useRef(0)
  const controllerRef = useRef<AbortController | null>(null)

  useEffect(() => {
    const pageController = new AbortController()
    const cancelRequest = () => {
      requestIdRef.current++
      controllerRef.current?.abort()
      controllerRef.current = null
      setLoading(false)
    }
    pageController.signal.addEventListener('abort', cancelRequest, { once: true })
    if (!active) pageController.abort()
    return () => pageController.abort()
  }, [active])
  const requestLoading = loading && active

  const validateAndParse = (file: File) => {
    const fileRevision = ++fileRevisionRef.current
    requestIdRef.current++
    controllerRef.current?.abort()
    controllerRef.current = null
    setRows([])
    setHeaders([])
    setError('')
    setResults(null)
    setSubmittedRows([])
    setLoading(false)
    setProgress(0)
    setFileName(file.name)
    if (file.size > 20 * 1024 * 1024) { setError('CSV vượt giới hạn 20 MB.'); return }
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      delimiter: '',
      transformHeader: (header) => header.trim(),
      complete: (parsed) => {
        if (fileRevision !== fileRevisionRef.current) return
        if (parsed.errors.length) { setError(`Lỗi CSV: ${parsed.errors[0].message}`); return }
        const names = parsed.meta.fields || []
        const meta = parsed.meta as typeof parsed.meta & { renamedHeaders?: Record<string, string> }
        if (Object.keys(meta.renamedHeaders ?? {}).length > 0 || new Set(names).size !== names.length) {
          setError('CSV có tên cột trùng nhau sau khi chuẩn hóa header.')
          return
        }
        const missing = RAW_FIELDS.filter((name) => !names.includes(name))
        if (missing.length) { setError(`Thiếu cột: ${missing.join(', ')}`); return }
        const reserved = ['predicted_wh', 'prediction_model', 'prediction_model_version'].filter((name) => names.includes(name))
        if (reserved.length) { setError(`CSV đã chứa cột kết quả: ${reserved.join(', ')}. Hãy dùng CSV đầu vào ban đầu.`); return }
        if (parsed.data.length > 50000) { setError('CSV vượt quá 50.000 bản ghi.'); return }
        if (!parsed.data.length) { setError('CSV không có bản ghi dữ liệu.'); return }
        for (let i = 0; i < parsed.data.length; i++) {
          const row = parsed.data[i]
          const date = String(row.date || '').trim()
          if (!validateLocalDateTime(date)) {
            setError(`Bản ghi ${i + 1}: ngày giờ không hợp lệ, dùng YYYY-MM-DD HH:MM:SS.`); return
          }
          for (const name of NUMERIC_FIELDS) {
            const value = String(row[name] ?? '').trim()
            if (value && value.toLowerCase() !== 'null' && (!Number.isFinite(Number(value)))) {
              setError(`Bản ghi ${i + 1}, cột ${name}: phải là số hữu hạn hoặc để trống.`); return
            }
          }
        }
        setHeaders(names)
        setRows(parsed.data)
      },
      error: (parseError) => {
        if (fileRevision === fileRevisionRef.current) setError(`Không đọc được CSV: ${parseError.message}`)
      },
    })
  }

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) validateAndParse(file)
    event.currentTarget.value = ''
  }

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    const file = event.dataTransfer.files?.[0]
    if (file) validateAndParse(file)
  }

  const predictCsv = async () => {
    if (!apiReady || !rows.length) return
    const fileRevision = fileRevisionRef.current
    const requestId = ++requestIdRef.current
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setLoading(true)
    setError('')
    setProgress(0)
    setResults(null)
    setSubmittedRows([])
    try {
      const predictions: number[] = []
      const submitted: Record<string, unknown>[] = []
      let predictionModel: string | null = null
      let predictionModelVersion: string | null = null
      for (let start = 0; start < rows.length; start += 300) {
        const batch = rows.slice(start, start + 300).map((row) => {
          const record: Record<string, unknown> = { date: String(row.date).trim().replace('T', ' ') }
          NUMERIC_FIELDS.forEach((name) => {
            const value = String(row[name] ?? '').trim()
            record[name] = value === '' || value.toLowerCase() === 'null' ? null : Number(value)
          })
          return record
        })
        submitted.push(...batch)
        const response: unknown = await apiRequest('/predict/batch', { records: batch }, {
          signal: controller.signal,
          onConnectionChange: (connected) => onConnectionChange(connected ? 'ok' : 'error'),
        })
        if (requestId !== requestIdRef.current || fileRevision !== fileRevisionRef.current
          || !active || activePageRef.current !== 'csv') return
        const validated = validateBatchPrediction(response, batch.length)
        if (predictionModel !== null && validated.model !== predictionModel) {
          throw new Error('CSV bị từ chối: các lô được xử lý bởi nhiều mô hình khác nhau.')
        }
        if (predictionModelVersion !== null && validated.model_version !== predictionModelVersion) {
          throw new Error('CSV bị từ chối: các lô có phiên bản mô hình khác nhau.')
        }
        predictionModel = validated.model
        predictionModelVersion = validated.model_version
        predictions.push(...validated.predictions_wh)
        setProgress(Math.min(rows.length, start + batch.length))
      }
      if (requestId !== requestIdRef.current || fileRevision !== fileRevisionRef.current
        || !active || activePageRef.current !== 'csv') return
      if (predictionModel === null || predictionModelVersion === null) {
        throw new Error('Không xác nhận được mô hình và phiên bản cho kết quả CSV.')
      }
      setResults(rows.map((row, index) => ({
        ...row,
        predicted_wh: predictions[index],
        prediction_model: predictionModel,
        prediction_model_version: predictionModelVersion,
      })))
      setSubmittedRows(submitted)
    } catch (error) {
      if (requestId === requestIdRef.current && fileRevision === fileRevisionRef.current
        && activePageRef.current === 'csv'
        && !(error instanceof DOMException && error.name === 'AbortError')) {
        setError(error instanceof Error ? error.message : 'Không thể dự đoán toàn bộ CSV.')
      }
    } finally {
      if (requestId === requestIdRef.current) setLoading(false)
    }
  }

  const downloadTemplate = () => {
    const csv = Papa.unparse([EXAMPLE], { columns: RAW_FIELDS })
    downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), 'smartenergy_input_template.csv')
  }

  const downloadResults = () => {
    if (!results) return
    const csv = Papa.unparse(results)
    downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }), 'smartenergy_predictions.csv')
  }

  const chartData = useMemo(() => results ? results.slice(0, 3000).map((row, index) => ({
    index: index + 1,
    predicted: Number(row.predicted_wh),
    actual: csvNumberOrNull(row.Appliances),
    date: String(row.date ?? ''),
  })) : [], [results])

  const emptyCount = rows.reduce((count, row) => count + NUMERIC_FIELDS.filter((name) => {
    const value = String(row[name] ?? '').trim()
    return value === '' || value.toLowerCase() === 'null'
  }).length, 0)

  return (
    <div className="page">
      <div className="page-heading">
        <div><p className="eyebrow">XỬ LÝ NHIỀU BẢN GHI</p><h1>Dự đoán CSV</h1><p>CSV cần đủ 25 cột đầu vào. Các cột thừa được giữ trong bảng kết quả.</p></div>
        <button className="secondary-button" onClick={downloadTemplate}>Tải CSV mẫu</button>
      </div>
      <section className="panel">
        <label className="dropzone" onDragOver={(event) => event.preventDefault()} onDrop={handleDrop}>
          <input type="file" accept=".csv,text/csv" aria-label="Chọn tệp CSV cảm biến"
            aria-describedby="csv-upload-help" onChange={handleFile} />
          <strong>Chọn hoặc kéo thả CSV</strong>
          <span id="csv-upload-help">{fileName || 'UTF-8, tối đa 20 MB và 50.000 bản ghi'}</span>
        </label>
      </section>
      {error && <div className="error-box" role="alert">{error}</div>}
      {rows.length > 0 && (
        <>
          <div className="stat-grid">
            <StatCard label="Bản ghi" value={rows.length.toLocaleString('vi-VN')} />
            <StatCard label="Cột đầu vào" value={RAW_FIELDS.length.toLocaleString('vi-VN')} />
            <StatCard label="Giá trị trống" value={emptyCount.toLocaleString('vi-VN')} />
          </div>
          <section className="panel">
            <div className="section-title"><h2>Xem trước dữ liệu đầu vào</h2><span>{Math.min(10, rows.length)} dòng</span></div>
            <DataTable rows={rows.slice(0, 10)} headers={headers} />
          </section>
          <button className="primary-button" onClick={predictCsv} disabled={!apiReady || requestLoading}>
            {requestLoading ? `Đang xử lý ${progress.toLocaleString('vi-VN')}/${rows.length.toLocaleString('vi-VN')}` : 'Dự đoán toàn bộ CSV'}
          </button>
        </>
      )}
      {requestLoading && <div className="progress-track"><div style={{ width: `${rows.length ? progress / rows.length * 100 : 0}%` }} /></div>}
      {results && (
        <>
          <section className="panel">
            <div className="section-title"><h2>Kết quả dự đoán</h2><button className="secondary-button" onClick={downloadResults}>Tải toàn bộ kết quả</button></div>
            <DataTable rows={results.slice(0, 50)} headers={[...headers, 'predicted_wh', 'prediction_model', 'prediction_model_version']} />
          </section>
          <details className="panel submitted-inputs">
            <summary>Xem đầu vào đã gửi ({submittedRows.length.toLocaleString('vi-VN')} bản ghi)</summary>
            <p>Hiển thị tối đa 50 bản ghi đầu tiên; ngày giờ đã chuẩn hóa và ô cảm biến trống được gửi là null.</p>
            <DataTable rows={submittedRows.slice(0, 50)} headers={RAW_FIELDS} />
          </details>
          <section className="panel chart-panel">
            <div className="section-title">
              <div><h2>Điện năng theo thứ tự bản ghi</h2><p>Trục ngang: thứ tự bản ghi · Trục dọc: Wh / khoảng 10 phút</p></div>
              {chartData.length < results.length && <span>Đang vẽ {chartData.length} / {results.length} dòng</span>}
            </div>
            <div className="chart-wrap">
              <ResponsiveContainer width="100%" height={330}>
                <LineChart data={chartData}>
                  <CartesianGrid stroke="#edf1ef" vertical={false} />
                  <XAxis dataKey="index" />
                  <YAxis label={{ value: 'Wh / khoảng 10 phút', angle: -90, position: 'insideLeft' }} />
                  <Tooltip
                    labelFormatter={(label, payload) => {
                      const date = payload[0]?.payload?.date
                      return typeof date === 'string' && date ? `Bản ghi ${String(label)} · ${date}` : `Bản ghi ${String(label)}`
                    }}
                    formatter={(value, name) => [`${displayNumber(value)} Wh`, String(name)]} />
                  <Legend />
                  {chartData.some((item) => item.actual != null) && <Line type="monotone" dataKey="actual" name="Điện năng thực tế (Appliances)" stroke="#94a3b8" dot={false} connectNulls={false} />}
                  <Line type="monotone" dataKey="predicted" name="Điện năng dự đoán" stroke="#16856f" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return <section className="panel stat-card"><span>{label}</span><strong>{value}</strong></section>
}

function DataTable({ rows, headers }: { rows: Record<string, unknown>[]; headers: string[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => (
          <tr key={index}>{headers.map((header) => <td key={header}>{displayNumber(row[header])}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  )
}

function ModelPage({ reports, apiInfo, loading, error, onRetry }: {
  reports: Reports | null
  apiInfo: ApiInfo | null
  loading: boolean
  error: string
  onRetry: () => void
}) {
  const info = reports?.model || apiInfo
  const ranking = reports?.validation_ranking || []
  const test = reports?.test_metrics || []
  const chart = ranking.filter((row) => Number.isFinite(Number(row.mae)) && Number.isFinite(Number(row.rmse))).map((row) => ({
    name: (row.model || 'Mô hình').replace('Regressor', '').replace('Dummy', 'Dummy'),
    MAE: Number(row.mae),
    RMSE: Number(row.rmse),
  }))
  const selectedModel = ranking.find((row) => row.model === info?.model)
  let parameterSummary = ''
  if (selectedModel?.params) {
    try {
      const parameters: unknown = JSON.parse(selectedModel.params)
      if (isRecord(parameters)) {
        parameterSummary = Object.entries(parameters)
          .filter(([, value]) => value === null || ['string', 'number', 'boolean'].includes(typeof value))
          .map(([name, value]) => `${name}=${String(value)}`)
          .join(' · ')
      }
    } catch {
      parameterSummary = ''
    }
  }
  const testR2 = info?.test_metrics.r2
  return (
    <div className="page">
      <div className="page-heading"><div><p className="eyebrow">PIPELINE ĐANG PHỤC VỤ</p><h1>Mô hình</h1></div></div>
      {error && <div className="warning-box" role="status"><strong>Không tải được báo cáo</strong><p>{error} Dữ liệu còn thiếu sẽ không được thay bằng giá trị mẫu.</p><button className="secondary-button" onClick={onRetry}>Tải lại báo cáo</button></div>}
      <div className="stat-grid model-stats">
        <StatCard label="Mô hình" value={info?.model || (loading ? 'Đang tải' : 'Chưa có dữ liệu')} />
        <StatCard label="Phiên bản" value={info?.model_version || 'Chưa có dữ liệu'} />
        <StatCard label="Dữ liệu fit" value={info?.fit_data || 'Chưa có dữ liệu'} />
      </div>
      <section className="panel config-panel">
        <h2>Cấu hình được chọn</h2>
        <p>{parameterSummary || 'Thiếu tham số mô hình trong báo cáo Validation.'}</p>
      </section>
      <section className="panel">
        <div className="section-title"><h2>So sánh Validation</h2><span>Các pipeline fit trên Train</span></div>
        {ranking.length ? (
          <DataTable rows={ranking} headers={['rank', 'model', 'split', 'mae', 'rmse', 'r2']} />
        ) : (
          <p className="empty-text">{loading ? 'Đang tải bảng so sánh từ API.' : 'Thiếu bảng so sánh Validation trong báo cáo.'}</p>
        )}
      </section>
      {chart.length > 0 && (
        <section className="panel chart-panel">
          <div className="section-title"><h2>MAE và RMSE trên Validation</h2><span>Đơn vị: Wh</span></div>
          <div className="chart-wrap">
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={chart}>
                <CartesianGrid stroke="#edf1ef" vertical={false} /><XAxis dataKey="name" /><YAxis /><Tooltip />
                <Legend /><Line type="monotone" dataKey="MAE" stroke="#16856f" strokeWidth={2} /><Line type="monotone" dataKey="RMSE" stroke="#8b9a86" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
      <section className="panel">
        <div className="section-title"><h2>Kết quả Test cuối</h2><span>Pipeline fit trên Train + Validation</span></div>
        {test.length ? <DataTable rows={test} headers={['model', 'split', 'mae', 'rmse', 'r2', 'fit_data']} /> : info?.test_metrics ? (
          <div className="metric-cards">
            <StatCard label="MAE" value={Number.isFinite(info.test_metrics.mae) ? `${displayNumber(info.test_metrics.mae)} Wh` : 'Thiếu dữ liệu'} />
            <StatCard label="RMSE" value={Number.isFinite(info.test_metrics.rmse) ? `${displayNumber(info.test_metrics.rmse)} Wh` : 'Thiếu dữ liệu'} />
            <StatCard label="R²" value={Number.isFinite(info.test_metrics.r2) ? displayNumber(info.test_metrics.r2) : 'Thiếu dữ liệu'} />
          </div>
        ) : <p className="empty-text">Thiếu chỉ số Test trong metadata và báo cáo.</p>}
        {Number(testR2 ?? test[0]?.r2) < 0 && (
          <div className="warning-box"><strong>R² âm và chất lượng Test hạn chế</strong><p>Mô hình có sai số bình phương lớn hơn cách luôn dự đoán giá trị trung bình của tập Test.</p></div>
        )}
      </section>
      {reports?.feature_importance.length ? (
        <section className="panel">
          <div className="section-title"><h2>Đặc trưng quan trọng</h2><span>Nguồn: Gradient Boosting pipeline Validation</span></div>
          <DataTable rows={reports.feature_importance.slice(0, 10)} headers={['feature', 'importance']} />
        </section>
      ) : <section className="panel"><p className="empty-text">Thiếu báo cáo độ quan trọng của đặc trưng.</p></section>}
    </div>
  )
}

function DataPage({ reports, apiInfo, loading, error, onRetry }: {
  reports: Reports | null
  apiInfo: ApiInfo | null
  loading: boolean
  error: string
  onRetry: () => void
}) {
  const info = reports?.model || apiInfo
  const dataset = reports?.dataset
  const splitSummary = reports?.split_summary || []
  return (
    <div className="page">
      <div className="page-heading"><div><p className="eyebrow">NGUỒN DỮ LIỆU VÀ TIỀN XỬ LÝ</p><h1>Dữ liệu</h1></div></div>
      {error && <div className="warning-box" role="status"><strong>Không tải được báo cáo</strong><p>{error} Dữ liệu còn thiếu sẽ không được thay bằng giá trị mẫu.</p><button className="secondary-button" onClick={onRetry}>Tải lại báo cáo</button></div>}
      <section className="panel intro-grid">
        <div><span>Tập dữ liệu</span><strong>{String(dataset?.name ?? 'Thiếu dữ liệu')}</strong></div>
        <div><span>Target</span><strong>{info?.target || String(dataset?.target ?? 'Thiếu dữ liệu')}</strong></div>
        <div><span>Đơn vị</span><strong>{info?.unit || String(dataset?.unit ?? 'Thiếu dữ liệu')}</strong></div>
        <div><span>Bản ghi</span><strong>{dataset?.rows == null ? 'Thiếu dữ liệu' : displayNumber(dataset.rows, 0)}</strong></div>
      </section>
      <section className="panel">
        <div className="section-title"><h2>Chia dữ liệu theo thời gian</h2><span>Không xáo trộn</span></div>
        {splitSummary.length
          ? <DataTable rows={splitSummary} headers={['dataset', 'rows', 'start_time', 'end_time']} />
          : <p className="empty-text">{loading ? 'Đang tải báo cáo chia dữ liệu.' : 'Thiếu bảng chia dữ liệu trong báo cáo.'}</p>}
      </section>
      <section className="panel">
        <h2>{dataset?.raw_feature_count == null ? 'Cột đầu vào' : `${displayNumber(dataset.raw_feature_count, 0)} cột đầu vào`}</h2>
        {info?.raw_features?.length
          ? <p className="chip-list">{info.raw_features.map((name) => <span key={name}>{name}</span>)}</p>
          : <p className="empty-text">Thiếu danh sách đặc trưng đầu vào trong metadata.</p>}
      </section>
      <section className="panel">
        <h2>Quy trình tiền xử lý</h2>
        <ol className="steps">
          <li><span>1</span><div><strong>Chuyển date thành thời gian</strong><p>Không kèm múi giờ.</p></div></li>
          <li><span>2</span><div><strong>Tạo hour, day_of_week, month</strong><p>Nâng 24 biến cảm biến thành 27 đặc trưng pipeline.</p></div></li>
          <li><span>3</span><div><strong>Điền giá trị thiếu</strong><p>Median được fit trên dữ liệu huấn luyện.</p></div></li>
          <li><span>4</span><div><strong>Chuẩn hóa</strong><p>StandardScaler được fit cùng pipeline, không fit lại khi dự đoán.</p></div></li>
          <li><span>5</span><div><strong>Chạy {info?.model || 'mô hình chưa xác định'}</strong><p>Ước lượng {info?.target || 'target chưa xác định'} ở cùng thời điểm.</p></div></li>
        </ol>
      </section>
      <section className="panel excluded-grid">
        <div><h2>Cột không dùng làm đầu vào</h2><p>{Array.isArray(dataset?.excluded_columns) && dataset.excluded_columns.length
          ? dataset.excluded_columns.map(String).join(' · ')
          : 'Thiếu danh sách cột loại trừ trong báo cáo.'}</p></div>
        <div><h2>Ghi chú</h2><p>Appliances là nhãn thực tế. Thuật toán chưa đánh giá dự báo trước 10 phút hoặc áp dụng sang căn nhà khác.</p></div>
      </section>
    </div>
  )
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

export default App
