import axios, { type AxiosError, type AxiosInstance } from 'axios'

/**
 * Normalised transport error. Every API module rejects with this type, so views can render one
 * error shape regardless of the endpoint.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly details?: unknown
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const baseUrl = import.meta.env.VITE_API_BASE_URL ?? '/api'

const client: AxiosInstance = axios.create({
  baseURL: baseUrl,
  timeout: 10_000,
  headers: { 'Content-Type': 'application/json' }
})

client.interceptors.response.use(
  response => response,
  (error: AxiosError) => {
    const status = error.response?.status ?? 0
    const payload = error.response?.data as { title?: string; detail?: string } | undefined
    return Promise.reject(
      new ApiError(payload?.detail ?? error.message, status, `http_${status}`, payload)
    )
  }
)

export async function getJson<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const { data } = await client.get<T>(path, { params })
  return data
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const { data } = await client.post<T>(path, body)
  return data
}
