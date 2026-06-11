import axios from 'axios'

const defaultApiVersion = 'v1'
const localApiBaseURL = 'http://localhost:8000/api'
const xamppApiBaseURL = 'http://localhost/Retail-API-Web-App-master_1/public/api'
const liveApiBaseURL = 'https://myorder.prangroup.com/api'
const configuredApiBaseURL = process.env.NEXT_PUBLIC_API_BASE_URL_V1 || process.env.NEXT_PUBLIC_API_BASE_URL || ''

function isLocalHost(hostname) {
  return ['localhost', '127.0.0.1', '::1'].includes(String(hostname || '').toLowerCase())
}

function isLocalApiURL(url) {
  try {
    return isLocalHost(new URL(url).hostname)
  } catch (error) {
    return false
  }
}

function normalizeBaseURL(url) {
  return String(url || '').replace(/\/+$/, '').replace(/\/v\d+$/i, '')
}

function versionedPath(path, version = defaultApiVersion) {
  const normalizedPath = String(path || '').startsWith('/') ? String(path || '') : `/${path || ''}`
  if (/^\/v\d+(\/|$)/i.test(normalizedPath)) {
    return normalizedPath
  }

  const normalizedVersion = String(version || defaultApiVersion).replace(/^\/+|\/+$/g, '')
  return `/${normalizedVersion}${normalizedPath}`
}

export function resolveBaseURL() {
  if (configuredApiBaseURL) {
    if (typeof window !== 'undefined' && !isLocalHost(window.location.hostname) && isLocalApiURL(configuredApiBaseURL)) {
      return liveApiBaseURL
    }

    return normalizeBaseURL(configuredApiBaseURL)
  }

  if (typeof window === 'undefined') {
    return liveApiBaseURL
  }

  if (isLocalHost(window.location.hostname)) {
    if (window.location.port === '8000' || window.location.port === '') {
      return `${window.location.origin}/api`
    }

    return localApiBaseURL
  }

  return liveApiBaseURL
}

function localBaseURLs() {
  if (configuredApiBaseURL || typeof window === 'undefined' || !isLocalHost(window.location.hostname)) {
    return [resolveBaseURL()]
  }

  const bases = window.location.port === '8000'
    ? [xamppApiBaseURL, localApiBaseURL]
    : [localApiBaseURL, xamppApiBaseURL, `${window.location.origin}/api`]

  return bases
    .map(normalizeBaseURL)
    .filter((url, index, urls) => urls.indexOf(url) === index)
}

const baseURL = resolveBaseURL()
const apiKey = process.env.NEXT_PUBLIC_API_KEY || 'f06ff43be382'

export const client = axios.create({
  baseURL,
  headers: {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ApiKey: apiKey,
    apikey: apiKey,
  },
})

client.interceptors.request.use((config) => {
  config.headers = {
    ...config.headers,
    ApiKey: apiKey,
    apikey: apiKey,
  }

  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('retail_web_token')
    if (token) {
      config.headers = {
        ...config.headers,
        Authorization: `Bearer ${token}`,
      }
    }
  }
  return config
})

function apiErrorFrom(error) {
  const data = error.response?.data
  const message = data?.message || error.message || 'Request failed'
  const apiError = new Error(message)
  apiError.status = error.response?.status
  apiError.errorData = data
  return apiError
}

function shouldRetryLocal(error) {
  return typeof window !== 'undefined'
    && isLocalHost(window.location.hostname)
    && (error.response?.status === 404 || !error.response)
}

async function requestWithLocalFallback(method, path, bodyOrParams) {
  const bases = localBaseURLs()
  let lastError = null
  const requestPath = versionedPath(path)

  for (const url of bases) {
    try {
      if (method === 'post') {
        const response = await client.post(requestPath, bodyOrParams, { baseURL: url })
        return response.data
      }

      const response = await client.get(requestPath, { baseURL: url, params: bodyOrParams })
      return response.data
    } catch (error) {
      lastError = error
      if (!shouldRetryLocal(error)) {
        throw apiErrorFrom(error)
      }
    }
  }

  throw apiErrorFrom(lastError)
}

export async function post(path, body) {
  try {
    return await requestWithLocalFallback('post', path, body)
  } catch (error) {
    throw error.response ? apiErrorFrom(error) : error
  }
}

export async function get(path, params = {}) {
  try {
    return await requestWithLocalFallback('get', path, params)
  } catch (error) {
    throw error.response ? apiErrorFrom(error) : error
  }
}
