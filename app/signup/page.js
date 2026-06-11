'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import {
  shopCodeDetails,
  registerWithShopCode,
  saveAuthData,
  detectCountryByIp,
  detectCountryByLocation,
  getCountryList,
  setSelectedCountry,
  getRetailOrderLocationParams,
} from '../../lib/auth'
import { logPageDebug } from '../../lib/debug'

function firstShopRecord(data) {
  return Array.isArray(data) ? data[0] : data
}

function pickValue(data, keys) {
  for (const key of keys) {
    if (data?.[key] != null && String(data[key]).trim() !== '') {
      return String(data[key])
    }
  }
  return ''
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M19 12H5" />
      <path d="m12 19-7-7 7-7" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  )
}

function PinPlusIcon() {
  return (
    <svg className="pin-plus-icon" viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">
      <path className="pin-body" d="M13 30s-9-8.1-9-16.2C4 8.4 8 4.4 13 4.4s9 4 9 9.4C22 21.9 13 30 13 30Z" />
      <circle className="pin-hole" cx="13" cy="13.5" r="3" />
      <path className="pin-plus" d="M24 2v9M19.5 6.5h9" />
    </svg>
  )
}

export default function Signup() {
  const router = useRouter()
  const [shopCode, setShopCode] = useState('')
  const [shopName, setShopName] = useState('')
  const [ownerName, setOwnerName] = useState('')
  const [shopAddress, setShopAddress] = useState('')
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [contName, setContName] = useState('')
  const [shopData, setShopData] = useState(null)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loading, setLoading] = useState(false)
  const [lookupLoading, setLookupLoading] = useState(false)
  const [addressLoading, setAddressLoading] = useState(false)
  const [locationLoading, setLocationLoading] = useState(false)
  const [countryLoading, setCountryLoading] = useState(true)
  const [countries, setCountries] = useState([])
  const [ipDetectFailed, setIpDetectFailed] = useState(false)

  useEffect(() => {
    logPageDebug('Signup')

    const loadCountriesAndDetect = async () => {
      try {
        const list = await getCountryList()
        if (list && list.length > 0) {
          setCountries(list)
        }
      } catch (listError) {
        console.warn('Country list load failed, using fallback:', listError)
      } finally {
        setCountryLoading(false)
      }

      try {
        const country = await detectCountryByLocation()
        if (country) {
          setContName(country)
          setSelectedCountry(country)
          setIpDetectFailed(false)
        } else {
          setIpDetectFailed(true)
        }
      } catch (locationError) {
        console.warn('Location country detect failed, trying IP fallback:', locationError)
        try {
          const country = await detectCountryByIp()
          if (country) {
            setContName(country)
            setSelectedCountry(country)
            setIpDetectFailed(false)
          } else {
            setIpDetectFailed(true)
          }
        } catch (ipError) {
          console.warn('Country auto-detect failed:', ipError)
          setIpDetectFailed(true)
        }
      }
    }

    loadCountriesAndDetect()
  }, [])

  const ensureSignupLocation = async () => {
    let locationParams = getRetailOrderLocationParams(contName)
    if (locationParams.latitude && locationParams.longitude) {
      return locationParams
    }

    try {
      const country = await detectCountryByLocation()
      setContName(country)
      setSelectedCountry(country)
      setIpDetectFailed(false)
      locationParams = getRetailOrderLocationParams(country)
    } catch (locationError) {
      console.warn('Register location detect failed, trying IP fallback:', locationError)
      const country = await detectCountryByIp()
      if (country) {
        setContName(country)
        setSelectedCountry(country)
        setIpDetectFailed(false)
        locationParams = getRetailOrderLocationParams(country)
      }
    }

    if (!locationParams.latitude || !locationParams.longitude) {
      throw new Error('Please allow location access and try again.')
    }

    return locationParams
  }

  const handleShopCodeLookup = async () => {
    setError('')
    setInfo('')
    if (!shopCode) {
      setError('Enter shop code')
      return
    }

    setLookupLoading(true)
    try {
      const response = await shopCodeDetails(shopCode, contName)
      const details = firstShopRecord(response.data)
      setShopData(details || null)

      if (details) {
        setShopName(pickValue(details, ['site_name', 'shop_name', 'name']))
        setOwnerName(pickValue(details, ['site_ownm', 'owner_name', 'owner']))
        setShopAddress(pickValue(details, ['site_adrs', 'shop_address', 'address']))
        setMobile(pickValue(details, ['site_mob1', 'shop_phone', 'mobile', 'phone']))
        setInfo('Shop code matched. Please set your password.')
      } else {
        setInfo('Shop code checked. Please complete your details.')
      }
    } catch (err) {
      setError(err.message || 'Shop code lookup failed')
    } finally {
      setLookupLoading(false)
    }
  }

  const clearShopCode = () => {
    setShopCode('')
    setShopData(null)
    setInfo('')
    setError('')
  }

  const handleUseCurrentAddress = async () => {
    setError('')
    setInfo('')

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.')
      return
    }

    setAddressLoading(true)
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords

        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
            {
              headers: {
                Accept: 'application/json',
              },
            }
          )
          const data = await response.json()
          const address = data.display_name || `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
          setShopAddress(address)
          setInfo('Current address added from your location.')
        } catch (geoError) {
          setError('Unable to load address from current location.')
        } finally {
          setAddressLoading(false)
        }
      },
      (positionError) => {
        setAddressLoading(false)
        if (positionError.code === positionError.PERMISSION_DENIED) {
          setError('Please allow location access to use current address.')
        } else {
          setError('Unable to determine your current location.')
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 60000,
      }
    )
  }

  const handleRegister = async () => {
    setError('')
    setInfo('')
    if (!shopName || !ownerName || !shopAddress || !mobile || !password) {
      setError('Fill all required fields')
      return
    }
    if (password !== confirmPassword) {
      setError('Password and confirm password do not match')
      return
    }

    setLoading(true)
    try {
      const locationParams = await ensureSignupLocation()
      const payload = {
        shop_code: shopCode,
        shop_name: shopName,
        owner_name: ownerName,
        shop_address: shopAddress,
        shop_phone: mobile,
        password,
        dlrm_id: pickValue(shopData, ['dlrm_id']) || '0',
        geo_lat: pickValue(locationParams, ['latitude']),
        geo_lon: pickValue(locationParams, ['longitude']),
        cont_name: contName,
      }
      const response = await registerWithShopCode(payload)
      saveAuthData(response.token, response.data)
      router.push('/dashboard')
    } catch (err) {
      setError(err.message || 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  const handleUseLocationForCountry = async () => {
    setError('')
    setInfo('')

    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.')
      return
    }

    setLocationLoading(true)
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords

        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`,
            {
              headers: {
                Accept: 'application/json',
              },
            }
          )
          const data = await response.json()
          const country = data.address?.country || data.address?.country_name || ''
          if (country) {
            setContName(country.toLowerCase())
            setSelectedCountry(country)
            setIpDetectFailed(false)
            setInfo('Country detected from location.')
          } else {
            setError('Unable to determine country from location.')
          }
        } catch (geoError) {
          setError('Unable to determine country from location.')
        } finally {
          setLocationLoading(false)
        }
      },
      (positionError) => {
        setLocationLoading(false)
        if (positionError.code === positionError.PERMISSION_DENIED) {
          setError('Please allow location access or enter country manually.')
        } else {
          setError('Unable to determine your location.')
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 60000,
      }
    )
  }

  return (
    <main className="screen signup-screen">
      <div className="signup-topbar">
        <button type="button" className="back-button" onClick={() => router.push('/')}>
          <BackIcon />
        </button>
        <span>Sign Up</span>
      </div>

      <div className="auth-card wide-card signup-card">
        <div className="auth-head">
          <h1>SignUp user with shop code !</h1>
        </div>

        <div className="shop-code-row">
          <label className="input-label">
            <span>Enter your shop code</span>
            <input
              value={shopCode}
              onChange={(event) => {
                setShopCode(event.target.value)
                setShopData(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  handleShopCodeLookup()
                }
              }}
              placeholder="8800035399"
              className="input-field"
            />
          </label>
          <button
            type="button"
            className="icon-button shop-code-button"
            onClick={shopData ? clearShopCode : handleShopCodeLookup}
            disabled={lookupLoading}
            title={shopData ? 'Clear shop code' : 'Load shop details'}
          >
            {lookupLoading ? '...' : <CloseIcon />}
          </button>
        </div>

        <div className="separator">--- OR signup with shop details ---</div>

        <label className="input-label">
          <span>Shop name</span>
          <input
            value={shopName}
            onChange={(event) => setShopName(event.target.value)}
            placeholder="Enter your shop name"
            className="input-field"
          />
        </label>

        <label className="input-label">
          <span>Owner name</span>
          <input
            value={ownerName}
            onChange={(event) => setOwnerName(event.target.value)}
            placeholder="Enter owner name"
            className="input-field"
          />
        </label>

        <label className="input-label">
          <span>Shop address</span>
          <div className="input-with-icon">
            <input
              value={shopAddress}
              onChange={(event) => setShopAddress(event.target.value)}
              placeholder="Enter shop address"
              className="input-field"
            />
            <button
              type="button"
              className="icon-button location-button"
              onClick={handleUseCurrentAddress}
              disabled={addressLoading}
              title="Use current address"
            >
              {addressLoading ? '...' : <PinPlusIcon />}
            </button>
          </div>
        </label>

        <label className="input-label">
          <span>Phone number</span>
          <input
            value={mobile}
            onChange={(event) => setMobile(event.target.value)}
            type="tel"
            placeholder="Enter phone number"
            className="input-field"
          />
        </label>

        <label className="input-label">
          <span>Password</span>
          <div className="password-input-wrapper">
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              className="input-field"
            />
            <button
              type="button"
              className="static-eye"
              onClick={() => setShowPassword((current) => !current)}
              title={showPassword ? 'Hide password' : 'Show password'}
            >
              <EyeIcon />
            </button>
          </div>
        </label>

        <label className="input-label">
          <span>Confirm password</span>
          <div className="password-input-wrapper">
            <input
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder="Confirm password"
              className="input-field"
            />
            <button
              type="button"
              className="static-eye"
              onClick={() => setShowConfirmPassword((current) => !current)}
              title={showConfirmPassword ? 'Hide password' : 'Show password'}
            >
              <EyeIcon />
            </button>
          </div>
        </label>

        {ipDetectFailed && (
          <label className="input-label">
            <span>Country</span>
            <select
              value={contName}
              onChange={(event) => {
                const value = event.target.value
                setContName(value)
                setSelectedCountry(value)
              }}
              className="input-field"
            >
              <option value="" disabled>
                {countryLoading ? 'Loading countries...' : 'Select your country'}
              </option>
              {countries.map((country) => (
                <option key={country.value} value={country.value}>
                  {country.label}
                </option>
              ))}
            </select>
          </label>
        )}

        {ipDetectFailed && (
          <div className="form-message info">
            Country could not be detected from IP. Please open location access or enter your country manually.
            <button
              type="button"
              className="secondary-button"
              onClick={handleUseLocationForCountry}
              disabled={locationLoading}
            >
              {locationLoading ? 'Opening...' : 'Open location'}
            </button>
          </div>
        )}

        {error && <p className="form-message error">{error}</p>}
        {info && <p className="form-message info">{info}</p>}

        <button className="primary-button" onClick={handleRegister} disabled={loading}>
          {loading ? 'Please wait...' : 'SIGN UP'}
        </button>

        <p className="bottom-note">
          already registered?{' '}
          <Link href="/" className="highlight-link">
            Login
          </Link>
        </p>
      </div>
    </main>
  )
}
