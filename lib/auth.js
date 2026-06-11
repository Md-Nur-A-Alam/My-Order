'use client'

import { post, get } from './api'

const defaultCountry = 'bangladesh'
const authSessionDurationMs = 7 * 24 * 60 * 60 * 1000
const retailLocationStorageKey = 'retail_location_params'
const pranDirectLoginMobile = '01704140104'

function normalizeMobileNumber(value) {
  return String(value || '').replace(/\D/g, '')
}

export function isPranDirectLoginMobile(mobile) {
  return normalizeMobileNumber(mobile) === pranDirectLoginMobile
}

export function getLoginCountryOverride(mobile) {
  return isPranDirectLoginMobile(mobile) ? defaultCountry : ''
}

const countryAliasMap = {
  bangladesh: 'bangladesh',
  bd: 'bangladesh',
  pran: 'bangladesh',
  'united arab emirates': 'united arab emirates',
  uae: 'united arab emirates',
  qatar: 'qatar',
  nepal: 'nepal',
  india: 'india',
  singapore: 'singapore',
  bahrain: 'bahrain',
  philippines: 'philippine',
  philippine: 'philippine',
  oman: 'oman',
  'saudi arabia': 'saudi arabia',
  saudi: 'saudi arabia',
  usa: 'usa',
  'united states': 'usa',
  uk: 'uk',
  'united kingdom': 'uk',
  one: 'ONE',
}

function normalizeCountryValue(value) {
  if (!value) return ''
  const normalized = String(value).trim().toLowerCase()
  return normalized ? countryAliasMap[normalized] || normalized : ''
}

export function setSelectedCountry(country) {
  if (typeof window === 'undefined') return
  const normalized = normalizeCountryValue(country)
  if (normalized) {
    localStorage.setItem('retail_selected_country', normalized)
  } else {
    localStorage.removeItem('retail_selected_country')
  }
}

export function getSelectedCountry() {
  if (typeof window === 'undefined') return defaultCountry
  const stored = localStorage.getItem('retail_selected_country')
  return normalizeCountryValue(stored) || defaultCountry
}

export async function detectCountryByIp() {
  if (typeof window === 'undefined') return null
  try {
    const response = await fetch('https://ipapi.co/json/')
    if (!response.ok) return null
    const data = await response.json()
    const countryName = data.country_name || data.country || ''
    const normalized = normalizeCountryValue(countryName)
    if (normalized) {
      setSelectedCountry(normalized)
      saveRetailLocationParams({
        cont_name: normalized,
        latitude: data.latitude != null ? String(data.latitude) : '',
        longitude: data.longitude != null ? String(data.longitude) : '',
        countryName: countryName || normalized,
        countryCode: data.country_code || data.country || '',
        state: data.region || '',
        city: data.city || '',
        postalCode: data.postal || '',
        addressLine: [data.city, data.region, countryName].filter(Boolean).join(', '),
      })
      return normalized
    }
  } catch (error) {
    console.warn('Country auto-detect failed:', error)
  }
  return null
}

function saveRetailLocationParams(params) {
  if (typeof window === 'undefined') return
  localStorage.setItem(retailLocationStorageKey, JSON.stringify(params))
}

function getRetailLocationParams() {
  if (typeof window === 'undefined') return null
  const stored = localStorage.getItem(retailLocationStorageKey)
  if (!stored) return null

  try {
    return JSON.parse(stored)
  } catch (error) {
    localStorage.removeItem(retailLocationStorageKey)
    return null
  }
}

function getBrowserPosition() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation is not supported by this browser.'))
      return
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 15000,
      maximumAge: 10 * 60 * 1000,
    })
  })
}

export async function detectCountryByLocation() {
  const position = await getBrowserPosition()
  const { latitude, longitude } = position.coords
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
    {
      headers: {
        Accept: 'application/json',
      },
    }
  )

  if (!response.ok) {
    throw new Error('Unable to determine country from location.')
  }

  const data = await response.json()
  const address = data.address || {}
  const country = normalizeCountryValue(address.country || address.country_name)

  if (!country) {
    throw new Error('Unable to determine country from location.')
  }

  setSelectedCountry(country)
  saveRetailLocationParams({
    cont_name: country,
    latitude: String(latitude),
    longitude: String(longitude),
    countryName: address.country || country,
    countryCode: String(address.country_code || '').toUpperCase(),
    state: address.state || address.region || address.state_district || '',
    city: address.city || address.town || address.village || address.municipality || '',
    postalCode: address.postcode || '',
    addressLine: data.display_name || `${latitude}, ${longitude}`,
  })

  return country
}

export async function detectCountryForLogin() {
  try {
    return await detectCountryByLocation()
  } catch (locationError) {
    console.warn('Location country detect failed, trying IP fallback:', locationError)
    const country = await detectCountryByIp()
    if (country) return country
    throw locationError
  }
}

const fallbackCountries = [
  { value: 'CS', label: 'CS' },
  { value: 'bangladesh', label: 'PRAN' },
  { value: 'united arab emirates', label: 'UAE' },
  { value: 'qatar', label: 'Qatar' },
  { value: 'RFL', label: 'RFL' },
  { value: 'singapore', label: 'Singapore' },
  { value: 'bahrain', label: 'Bahrain' },
  { value: 'nepal', label: 'Nepal' },
  { value: 'india', label: 'India' },
  { value: 'India_RFL', label: 'India_RFL' },
  { value: 'philippine', label: 'Philippine' },
  { value: 'somaliland', label: 'Somaliland' },
  { value: 'ghana', label: 'Ghana' },
  { value: 'malaysia', label: 'Malaysia' },
  { value: 'saudi arabia', label: 'KSA' },
  { value: 'italy', label: 'Italy' },
  { value: 'kuwait', label: 'Kuwait' },
  { value: 'canada', label: 'CANADA' },
  { value: 'palestine', label: 'Palestine' },
  { value: 'brunei', label: 'Brunei' },
  { value: 'sierra Leone', label: 'Sierra Leone' },
  { value: 'salalah', label: 'Salalah' },
  { value: 'muscat', label: 'Muscat' },
  { value: 'USA', label: 'USA' },
  { value: 'UK', label: 'UK' },
  { value: 'ONE', label: 'ONE' },
  { value: 'TWO', label: 'TWO' },
  { value: 'Cambodia', label: 'Cambodia' },
  { value: 'Vietnam', label: 'Vietnam' },
  { value: 'Laos', label: 'Laos' },
  { value: 'Fiji', label: 'Fiji' },
  { value: 'maldives', label: 'Maldives' },
  { value: 'Indonesia', label: 'Indonesia' },
  { value: 'Bhutan', label: 'Bhutan' },
  { value: 'Myanmar', label: 'Myanmar' },
  { value: 'China', label: 'China' },
  { value: 'Iraq', label: 'Iraq' },
  { value: 'S.Africa', label: 'S.Africa' },
  { value: 'Afghan', label: 'Afghan' },
  { value: 'Solomon', label: 'Solomon' },
  { value: 'New Zealand', label: 'New Zealand' },
  { value: 'Samoa', label: 'Samoa' },
  { value: 'Vanuatu', label: 'Vanuatu' },
  { value: 'Tonga', label: 'Tonga' },
  { value: 'PNG', label: 'PNG' },
]

export async function getCountryList() {
  try {
    const response = await get('/retail/countries')
    if (response && response.status && response.data && Array.isArray(response.data)) {
      return response.data
    }
  } catch (error) {
    console.warn('Country list API failed, using fallback:', error)
  }
  return fallbackCountries
}

function getCountryParam(cont_name) {
  const normalized = normalizeCountryValue(cont_name)
  return normalized || getSelectedCountry() || defaultCountry
}

function retailLocationParams(cont_name) {
  const country = getCountryParam(cont_name)
  const savedLocation = getRetailLocationParams()
  if (savedLocation) {
    return {
      ...savedLocation,
      cont_name: country,
    }
  }

  return {
    cont_name: country,
    latitude: '',
    longitude: '',
    countryName: country,
    countryCode: '',
    state: '',
    city: '',
    postalCode: '',
    addressLine: '',
  }
}

function compactQuery(params) {
  const query = new URLSearchParams()

  Object.entries(params || {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    query.set(key, String(value))
  })

  return query.toString()
}

function retailCountryQuery(cont_name) {
  return compactQuery({
    cont_name: getCountryParam(cont_name),
  })
}

export function getRetailOrderLocationParams(cont_name) {
  return retailLocationParams(cont_name)
}

export function saveAuthData(token, user) {
  if (typeof window === 'undefined') return
  localStorage.setItem('retail_web_token', token)
  localStorage.setItem('retail_web_expires_at', String(Date.now() + authSessionDurationMs))
  if (user != null) {
    localStorage.setItem('retail_web_user', JSON.stringify(user))
    if (user.cont_name || user.country) {
      setSelectedCountry(user.cont_name || user.country)
    }
  } else {
    localStorage.removeItem('retail_web_user')
  }
}

export function clearAuthData() {
  if (typeof window === 'undefined') return
  localStorage.removeItem('retail_web_token')
  localStorage.removeItem('retail_web_user')
  localStorage.removeItem('retail_web_expires_at')
  localStorage.removeItem(retailLocationStorageKey)
}

export async function loginWithPassword(mobile, password, cont_name) {
  const country = getLoginCountryOverride(mobile) || cont_name
  const response = await post('/retail/loginWithPassword', {
    mobile,
    password,
    cont_name: getCountryParam(country),
  })
  if (!response.status) {
    throw new Error(response.message || 'Login failed')
  }
  return response
}

export async function requestOtp(mobile, cont_name) {
  const country = getLoginCountryOverride(mobile) || cont_name
  const response = await post('/retail/login/otp', {
    mobile,
    cont_name: getCountryParam(country),
  })
  if (!response.status) {
    throw new Error(response.message || 'OTP request failed')
  }
  return response
}

export async function confirmOtp(mobile, retail_otp, cont_name) {
  const country = getLoginCountryOverride(mobile) || cont_name
  const response = await post('/retail/login', {
    mobile,
    retail_otp,
    cont_name: getCountryParam(country),
  })
  if (!response.status) {
    throw new Error(response.message || 'OTP verification failed')
  }
  return response
}

export async function chatbotLoginByShopCode(shop_code, cont_name = 'ONE', cont_id = '') {
  const response = await post('/retail/chatbot-login', {
    shop_code,
    cont_name: getCountryParam(cont_name),
    cont_id,
  })
  if (!response.status) {
    throw new Error(response.message || 'Unable to login with shop code')
  }
  return response
}

export async function shopCodeDetails(shop_code, cont_name) {
  const response = await post('/retail/shopCodeDetails', {
    shop_code,
    cont_name: getCountryParam(cont_name),
  })
  if (!response.status) {
    throw new Error(response.message || 'Shop code lookup failed')
  }
  return response
}

export async function registerWithShopCode(payload) {
  const normalizedCountry = getCountryParam(payload.cont_name)
  const query = new URLSearchParams(retailLocationParams(normalizedCountry)).toString()
  const response = await post(`/retail/registerWithShopCode?${query}`, {
    ...payload,
    cont_name: normalizedCountry,
  })
  if (!response.status) {
    throw new Error(response.message || 'Registration failed')
  }
  setSelectedCountry(normalizedCountry)
  return response
}

export async function getAuthUser() {
  if (typeof window === 'undefined') return null
  const expiresAt = Number(localStorage.getItem('retail_web_expires_at') || 0)
  if (!expiresAt || Date.now() > expiresAt) {
    clearAuthData()
    return null
  }

  const user = localStorage.getItem('retail_web_user')
  if (!user) return null

  const normalized = user.trim()
  if (normalized === '' || normalized === 'undefined' || normalized === 'null') {
    localStorage.removeItem('retail_web_user')
    return null
  }

  try {
    return JSON.parse(normalized)
  } catch (error) {
    console.warn('Invalid retail_web_user data, clearing storage:', error)
    localStorage.removeItem('retail_web_user')
    return null
  }
}

export async function fetchShopDetails(shop_code, cont_name) {
  const response = await post('/retail/shopDetails', {
    shop_code,
    cont_name: getCountryParam(cont_name),
  })
  if (!response.status) {
    throw new Error(response.message || 'Unable to load shop details')
  }
  return Array.isArray(response.data) ? response.data[0] : response.data
}

export async function fetchHomePageData(shop_code, cont_name) {
  const params = {
    ...retailLocationParams(cont_name),
    shop_code,
  }
  const query = new URLSearchParams(params).toString()
  const response = await get(`/homepage/products?${query}`)
  if (Array.isArray(response)) {
    return response
  }
  if (!response?.status) {
    throw new Error(response.message || 'Unable to load homepage data')
  }
  return Array.isArray(response.data) ? response.data : []
}

export async function fetchCategoryList(cont_name) {
  const query = new URLSearchParams(retailLocationParams(cont_name)).toString()
  const response = await get(`/category?${query}`)
  if (!response?.status) {
    throw new Error(response.message || 'Unable to load categories')
  }
  const payload = response.data
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.data)) return payload.data
  return []
}

export async function fetchCategoryDetails(categoryId, cont_name) {
  const query = new URLSearchParams(retailLocationParams(cont_name)).toString()
  const response = await get(`/category/${categoryId}?${query}`)
  if (!response?.status) {
    throw new Error(response.message || 'Unable to load category')
  }
  return response.data
}

function productListPayload(response) {
  return response?.data ?? response?.code ?? response
}

function productListItems(payload) {
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.data)) return payload.data
  return []
}

export async function fetchProductList(listId, cont_name, page = 1) {
  const params = {
    ...retailLocationParams(cont_name),
    per_page: 20,
    page,
  }
  const products = []
  let currentPage = Math.max(1, Number(page) || 1)
  let lastPage = currentPage

  do {
    params.page = currentPage
    const query = new URLSearchParams(params).toString()
    const response = await get(`/products/list/${listId}?${query}`)
    const payload = productListPayload(response)
    const items = productListItems(payload)

    if (!response?.status && items.length === 0 && !payload?.last_page) {
      throw new Error(response.message || 'Unable to load products')
    }

    products.push(...items)
    lastPage = Number(payload?.last_page) || currentPage
    currentPage += 1
  } while (currentPage <= lastPage)

  return products
}

export async function fetchProductListPage(listId, cont_name, page = 1) {
  const params = {
    ...retailLocationParams(cont_name),
    per_page: 20,
    page,
  }
  const query = new URLSearchParams(params).toString()
  const response = await get(`/products/list/${listId}?${query}`)
  const payload = productListPayload(response)
  return productListItems(payload)
}

export async function fetchProductSearch(searchText, cont_name, page = 1) {
  const params = {
    ...retailLocationParams(cont_name),
    search_text: searchText,
    per_page: 20,
    page,
  }
  const query = new URLSearchParams(params).toString()
  const response = await get(`/products/search?${query}`)
  if (!response?.status) {
    throw new Error(response.message || 'Unable to search products')
  }
  const payload = productListPayload(response)
  return productListItems(payload)
}

export async function fetchProductDetails(productId, cont_name) {
  const query = new URLSearchParams(retailLocationParams(cont_name)).toString()
  const response = await get(`/products/${productId}?${query}`)
  if (!response?.status) {
    throw new Error(response.message || 'Unable to load product details')
  }
  return response.data
}

export async function storeOrder(payload) {
  const response = await post('/store-order', payload)
  if (!response?.status) {
    throw new Error(response?.message || 'Unable to place order')
  }
  return response
}

export async function fetchUserOrderDetails(userId, cont_name, page = 1) {
  const params = {
    ...retailLocationParams(cont_name),
    page,
  }
  const query = new URLSearchParams(params).toString()
  const response = await get(`/user/order-details/${userId}?${query}`)
  if (!response?.status) {
    throw new Error(response.message || 'Unable to load orders')
  }
  const payload = response.data
  if (Array.isArray(payload)) return payload
  if (Array.isArray(payload?.data)) return payload.data
  return []
}

export async function fetchOrdersForGRV(cont_name, userId) {
  const query = retailCountryQuery(cont_name)
  const response = await get(`/return/delivered-orders/${encodeURIComponent(userId)}?${query}`)
  if (!response?.status) {
    throw new Error(response?.message || 'Unable to load GRV orders')
  }
  const data = response.data
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.data)) return data.data
  return []
}

export async function fetchGrvReasons(cont_name) {
  const query = retailCountryQuery(cont_name)
  const response = await get(`/return/reasons?${query}`)
  if (!response?.status) {
    throw new Error(response?.message || 'Unable to load GRV reasons')
  }
  const data = response.grv_reason ?? response.data
  return Array.isArray(data) ? data : []
}

export async function fetchReturnList(cont_name, userId) {
  const query = retailCountryQuery(cont_name)
  const response = await get(`/return/list/${encodeURIComponent(userId)}?${query}`)
  if (!response?.status) {
    throw new Error(response?.message || 'Unable to load return list')
  }
  const data = response.data
  if (Array.isArray(data)) return data
  if (Array.isArray(data?.data)) return data.data
  return []
}

export async function submitGrvReturn(payload) {
  const response = await post('/order/grvSave', {
    ...payload,
    line_data: typeof payload.line_data === 'string' ? payload.line_data : JSON.stringify(payload.line_data || []),
  })
  if (!response?.status) {
    const error = new Error(response?.message || 'Unable to submit return')
    error.errorData = response
    throw error
  }
  return response
}

export async function logoutApi() {
  await get('/retail/logout')
  clearAuthData()
}
