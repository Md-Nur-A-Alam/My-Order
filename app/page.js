'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { loginWithPassword, requestOtp, confirmOtp, saveAuthData, getAuthUser, detectCountryForLogin, getLoginCountryOverride, chatbotLoginByShopCode } from '../lib/auth'
import { logPageDebug } from '../lib/debug'

export default function Home() {
  const router = useRouter()
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [otp, setOtp] = useState('')
  const [otpSent, setOtpSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [loginCountry, setLoginCountry] = useState('')
  const [timer, setTimer] = useState(60)
  const [canResend, setCanResend] = useState(false)
  const [otpTimerKey, setOtpTimerKey] = useState(0)

  useEffect(() => {
    logPageDebug('Login')

    const redirectLoggedInUser = async () => {
      const params = new URLSearchParams(window.location.search)
      const shopCode = params.get('shopCode') || params.get('shop_code')
      const countryId = params.get('cont_id') || params.get('country_id') || ''
      const orderMode = params.get('order')
      if (shopCode) {
        setLoading(true)
        setInfo('Opening shop...')
        setError('')
        try {
          const response = await chatbotLoginByShopCode(shopCode, 'ONE', countryId)
          saveAuthData(response.token, response.data)
          localStorage.setItem('retail_chatbot_entry', orderMode === '0' ? 'returns' : 'home')
          router.replace('/dashboard')
        } catch (chatbotError) {
          setError(chatbotError.message || 'Unable to open shop from chatbot link')
        } finally {
          setLoading(false)
        }
        return
      }

      const user = await getAuthUser()
      if (user?.site_code) {
        router.replace('/dashboard')
      }
    }

    redirectLoggedInUser()
  }, [router])

  useEffect(() => {
    if (!otpSent) {
      return undefined
    }

    setTimer(60)
    setCanResend(false)

    const interval = setInterval(() => {
      setTimer((current) => {
        if (current <= 1) {
          setCanResend(true)
          clearInterval(interval)
          return 0
        }
        return current - 1
      })
    }, 1000)

    return () => clearInterval(interval)
  }, [otpSent, otpTimerKey])

  const resetOtpScreen = () => {
    setOtp('')
    setOtpSent(false)
    setInfo('')
    setError('')
    setTimer(60)
    setCanResend(false)
  }

  const getLoginCountry = async (loginMobile = mobile) => {
    const countryOverride = getLoginCountryOverride(loginMobile)
    if (countryOverride) {
      setLoginCountry(countryOverride)
      return countryOverride
    }
    if (loginCountry) return loginCountry
    setInfo('Checking your country from location...')
    const country = await detectCountryForLogin()
    setLoginCountry(country)
    setInfo(`Country detected: ${country}`)
    return country
  }

  const handlePasswordLogin = async () => {
    setError('')
    setInfo('')
    if (!mobile || !password) {
      setError('Enter phone and password')
      return
    }
    setLoading(true)

    try {
      const country = await getLoginCountry(mobile)
      const response = await loginWithPassword(mobile, password, country)
      saveAuthData(response.token, response.data)
      router.push('/dashboard')
    } catch (err) {
      setError(err.message || 'Please allow location access and try again.')
    } finally {
      setLoading(false)
    }
  }

  const handleSendOtp = async () => {
    setError('')
    setInfo('')
    if (!mobile) {
      setError('Enter your phone number first')
      return
    }

    setLoading(true)
    try {
      const country = await getLoginCountry(mobile)
      const response = await requestOtp(mobile, country)
      setOtpSent(true)
      setInfo(response.message || 'OTP sent. Please check your phone.')
      setOtpTimerKey((current) => current + 1)
    } catch (err) {
      setError(err.message || 'Unable to send OTP.')
    } finally {
      setLoading(false)
    }
  }

  const handleConfirmOtp = async () => {
    setError('')
    setInfo('')
    if (!otp) {
      setError('Enter OTP code')
      return
    }

    setLoading(true)
    try {
      const country = await getLoginCountry(mobile)
      const response = await confirmOtp(mobile, otp, country)
      saveAuthData(response.token, response.data)
      router.push('/dashboard')
    } catch (err) {
      setError(err.message || 'OTP login failed.')
    } finally {
      setLoading(false)
    }
  }

  const handleResendOtp = async () => {
    if (!canResend) {
      return
    }

    setError('')
    setInfo('')
    setLoading(true)
    try {
      const country = await getLoginCountry(mobile)
      const response = await requestOtp(mobile, country)
      setOtpSent(true)
      setInfo(response.message || 'OTP resent. Please check your phone.')
      setTimer(60)
      setCanResend(false)
      setOtpTimerKey((current) => current + 1)
    } catch (err) {
      setError(err.message || 'Unable to resend OTP.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="screen login-screen">
      <div className="auth-card">
        <div className="auth-head">
          <h1>{otpSent ? 'We just sent you an OTP code' : 'Login with phone number and password or OTP'}</h1>
          {otpSent && (
            <p className="otp-info">
              Please submit your OTP when you receive it. If you don't receive any OTP,
              use the resend button below.
            </p>
          )}
        </div>

        {!otpSent ? (
          <>
            <label className="input-label">
              <span>Phone number</span>
              <input
                value={mobile}
                onChange={(event) => setMobile(event.target.value)}
                type="tel"
                placeholder="Enter your phone number"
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
                  className="password-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>

            {error && <p className="form-message error">{error}</p>}
            {info && <p className="form-message info">{info}</p>}

            <button className="primary-button" onClick={handlePasswordLogin} disabled={loading}>
              {loading ? 'Please wait...' : 'LOGIN'}
            </button>

            <div className="divider">
              <span>----OR----</span>
            </div>

            <button className="primary-button" onClick={handleSendOtp} disabled={loading}>
              {loading ? 'Please wait...' : 'LOGIN WITH OTP'}
            </button>

            <p className="bottom-note signup-note">
              new user?{' '}
              <Link href="/signup" className="highlight-link">
                SignUp
              </Link>
            </p>
          </>
        ) : (
          <>
            <label className="input-label">
              <span>OTP code</span>
              <input
                value={otp}
                onChange={(event) => setOtp(event.target.value)}
                type="text"
                placeholder="Enter your OTP code"
                className="input-field"
              />
            </label>

            {error && <p className="form-message error">{error}</p>}
            {info && <p className="form-message info">{info}</p>}

            <button className="primary-button" onClick={handleConfirmOtp} disabled={loading}>
              {loading ? 'Please wait...' : 'SUBMIT OTP'}
            </button>

            <div className="otp-actions">
              <button type="button" className="timer-box" disabled>
                {timer > 0 ? `00:${timer.toString().padStart(2, '0')}` : '00:00'}
              </button>
              <button
                type="button"
                className="resend-button"
                onClick={handleResendOtp}
                disabled={!canResend || loading}
              >
                {loading ? 'Please wait...' : 'RESEND OTP'}
              </button>
            </div>

            <button type="button" className="link-button" onClick={resetOtpScreen}>
              Login with Password
            </button>
          </>
        )}
      </div>
    </main>
  )
}
