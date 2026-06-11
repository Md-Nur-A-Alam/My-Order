'use client'

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  clearAuthData,
  fetchCategoryList,
  fetchCategoryDetails,
  fetchHomePageData,
  fetchProductDetails,
  fetchProductList,
  fetchProductSearch,
  fetchUserOrderDetails,
  fetchOrdersForGRV,
  fetchGrvReasons,
  fetchReturnList,
  getRetailOrderLocationParams,
  getAuthUser,
  storeOrder,
  submitGrvReturn,
} from '../../lib/auth'
import { logPageDebug } from '../../lib/debug'

function sectionItems(section) {
  return Array.isArray(section?.data?.data_list) ? section.data.data_list.filter(Boolean) : []
}

const imageBaseUrl = process.env.NEXT_PUBLIC_IMAGE_BASE_URL || 'https://sgp1.digitaloceanspaces.com/spro/'
const cartStoragePrefix = 'retail_cart'
const returnHistoryStoragePrefix = 'retail_return_history'

function validImage(src) {
  if (!src || typeof src !== 'string') return ''
  const normalized = src.trim()
  if (!normalized || normalized.endsWith('/spro/') || normalized.endsWith('/spro')) return ''
  if (/^(https?:)?\/\//i.test(normalized) || /^(data|blob):/i.test(normalized)) {
    return normalized.startsWith('//') ? `https:${normalized}` : normalized
  }

  const base = imageBaseUrl.replace(/\/+$/, '')
  let path = normalized.replace(/^\/+/, '')

  if (base.toLowerCase().endsWith('/spro') && path.toLowerCase().startsWith('spro/')) {
    path = path.slice(5)
  }

  return path ? `${base}/${path}` : ''
}

function itemImage(item) {
  return validImage(item?.image) || validImage(item?.image_2) || validImage(item?.amim_imgl) || validImage(item?.amim_imic)
}

function ImageWithFallback({ src, alt, className, loading = 'lazy' }) {
  const [failed, setFailed] = useState(false)
  const image = failed ? '' : validImage(src)

  useEffect(() => {
    setFailed(false)
  }, [src])

  if (!image) {
    return <div className={`broken-image ${className || ''}`} aria-label={alt || 'Image unavailable'}></div>
  }

  return <img className={className} src={image} alt={alt} loading={loading} onError={() => setFailed(true)} />
}

function productName(product) {
  return product?.name || product?.Item_Name || product?.amim_name || product?.product_name || 'Product'
}

function productPrice(product) {
  return product?.new_price ?? product?.price ?? product?.Item_Rate ?? product?.item_price ?? product?.ordd_uprc ?? 0
}

function productOldPrice(product) {
  return product?.old_price ?? product?.old ?? product?.Grv_Item_Price ?? product?.item_old_price ?? 0
}

function productCode(product) {
  return product?.product_code || product?.code || product?.Item_Code || product?.Item_Id || product?.id || ''
}

function productMinOrderQty(product) {
  return Math.max(1, Number(product?.min_order_qty) || 1)
}

function money(value) {
  const amount = Number(value)
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00'
}

function currencyFromShop(shop) {
  return String(shop?.cont_cncy || shop?.currency || 'BDT').trim() || 'BDT'
}

function currencyAmount(value, currencyCode = 'BDT') {
  return `${currencyCode} ${money(value)}`
}

function cartKey(product) {
  return String(product?.id || product?.Item_Id || product?.code || productName(product))
}

function cartStorageKey(shop) {
  const shopKey = shop?.site_code || shop?.site_id || shop?.id || shop?.user_id || 'guest'
  return `${cartStoragePrefix}_${shopKey}`
}

function readStoredCart(shop) {
  if (typeof window === 'undefined' || !shop) return {}

  try {
    const stored = sessionStorage.getItem(cartStorageKey(shop))
    if (!stored) return {}

    const parsed = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}

    return Object.entries(parsed).reduce((next, [key, line]) => {
      const qty = Number(line?.qty) || 0
      if (key && line?.product && qty > 0) {
        next[key] = {
          product: line.product,
          qty,
        }
      }
      return next
    }, {})
  } catch (error) {
    console.warn('Unable to restore cart from session:', error)
    sessionStorage.removeItem(cartStorageKey(shop))
    return {}
  }
}

function saveStoredCart(shop, cart) {
  if (typeof window === 'undefined' || !shop) return

  const key = cartStorageKey(shop)
  if (Object.keys(cart).length === 0) {
    sessionStorage.removeItem(key)
    return
  }

  sessionStorage.setItem(key, JSON.stringify(cart))
}

function clearStoredCart(shop) {
  if (typeof window === 'undefined' || !shop) return
  sessionStorage.removeItem(cartStorageKey(shop))
}

function returnHistoryStorageKey(shop) {
  const shopKey = shop?.site_code || shop?.site_id || shop?.id || shop?.user_id || 'guest'
  return `${returnHistoryStoragePrefix}_${shopKey}`
}

function returnHistoryKey(item) {
  return String(
    item?.return_number ||
    item?.rtan_rtnm ||
    item?.id ||
    `${item?.ordm_ornm || ''}_${item?.return_date || item?.rtan_date || ''}_${item?.rtan_amnt || ''}`
  )
}

function mergeReturnHistory(...groups) {
  const merged = []
  const seen = new Set()

  groups.flat().forEach((item) => {
    const key = returnHistoryKey(item)
    if (!item || seen.has(key)) return
    seen.add(key)
    merged.push(item)
  })

  return merged
}

function readStoredReturnHistory(shop) {
  if (typeof window === 'undefined' || !shop) return []

  try {
    const stored = localStorage.getItem(returnHistoryStorageKey(shop))
    if (!stored) return []
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.warn('Unable to restore return history:', error)
    localStorage.removeItem(returnHistoryStorageKey(shop))
    return []
  }
}

function saveStoredReturnHistory(shop, history) {
  if (typeof window === 'undefined' || !shop) return

  if (!history.length) {
    localStorage.removeItem(returnHistoryStorageKey(shop))
    return
  }

  localStorage.setItem(returnHistoryStorageKey(shop), JSON.stringify(history))
}

const grvDamageTypesByModule = {
  1: [
    { id: 1, name: 'Used GRV' },
    { id: 2, name: 'Intake GRV' },
  ],
  2: [
    { id: 1, name: 'No-Sellable' },
    { id: 2, name: 'Sellable' },
  ],
}

function grvDamageTypes(moduleType) {
  return grvDamageTypesByModule[Number(moduleType)] || grvDamageTypesByModule[1]
}

function normalizeGrvReason(reason) {
  return {
    id: Number(reason?.Reason_id ?? reason?.id),
    name: String(reason?.Reason_Name ?? reason?.name ?? '').trim(),
  }
}

function OrderIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6.5 7.5 12 4.5l5.5 3-5.5 3-5.5-3Z" />
      <path d="M6.5 7.5v6.7l5.5 3.3v-7" />
      <path d="M17.5 7.5v6.7L12 17.5" />
      <path d="m9.2 5.9 5.6 3" />
    </svg>
  )
}

function ReturnIcon({ className = '' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 7H4v4" />
      <path d="M4 7h10.5a5.5 5.5 0 1 1 0 11H10" />
      <path d="m10 15-3 3 3 3" />
    </svg>
  )
}

export default function Dashboard() {
  const router = useRouter()
  const [shopInfo, setShopInfo] = useState(null)
  const [homeSections, setHomeSections] = useState([])
  const [apiCategories, setApiCategories] = useState([])
  const [activePage, setActivePage] = useState('home')
  const [pageTitle, setPageTitle] = useState('')
  const [listProducts, setListProducts] = useState([])
  const [orders, setOrders] = useState([])
  const [subCategories, setSubCategories] = useState([])
  const [cart, setCart] = useState({})
  const [cartRestored, setCartRestored] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [pageLoading, setPageLoading] = useState(false)
  const [error, setError] = useState('')
  const [orderLoading, setOrderLoading] = useState(false)
  const [orderSuccess, setOrderSuccess] = useState(null)
  const sliderTrackRef = useRef(null)
  const chatbotEntryHandledRef = useRef(false)
  const [sliderIndex, setSliderIndex] = useState(0)
  const [qtyModalOpen, setQtyModalOpen] = useState(false)
  const [cartonDraft, setCartonDraft] = useState(0)
  const [pieceDraft, setPieceDraft] = useState(1)
  const [qtyFactor, setQtyFactor] = useState(1)
  const [qtyProduct, setQtyProduct] = useState(null)
  const [selectedProduct, setSelectedProduct] = useState(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [pageHistory, setPageHistory] = useState([])
  const [searchText, setSearchText] = useState('')
  const [rowScrollState, setRowScrollState] = useState({})
  const [selectedReturnOrder, setSelectedReturnOrder] = useState(null)
  const [returnLines, setReturnLines] = useState({})
  const [returnReasonId, setReturnReasonId] = useState('')
  const [returnTypeId, setReturnTypeId] = useState(1)
  const [returnSubmitting, setReturnSubmitting] = useState(false)
  const [returnSuccess, setReturnSuccess] = useState('')
  const [returnErrors, setReturnErrors] = useState([])
  const [returnTab, setReturnTab] = useState('orders')
  const [returnHistory, setReturnHistory] = useState([])
  const [returnReasons, setReturnReasons] = useState([])

  useEffect(() => {
    logPageDebug('Dashboard')

    const initialize = async () => {
      const user = await getAuthUser()
      if (!user?.site_code) {
        router.push('/')
        return
      }

      setShopInfo(user)
      setCart(readStoredCart(user))
      setCartRestored(true)
      try {
        const [sections, categoryList] = await Promise.all([
          fetchHomePageData(user.site_code, user.cont_name || user.country),
          fetchCategoryList(user.cont_name || user.country).catch((categoryError) => {
            console.warn('Category API failed, using homepage categories:', categoryError)
            return []
          }),
        ])
        setHomeSections(Array.isArray(sections) ? sections : [])
        setApiCategories(Array.isArray(categoryList) ? categoryList : [])
      } catch (loadError) {
        setError(loadError.message || 'Unable to load homepage data')
      } finally {
        setLoading(false)
      }
    }

    initialize()
  }, [router])

  useEffect(() => {
    if (!cartRestored || !shopInfo) return
    saveStoredCart(shopInfo, cart)
  }, [cart, cartRestored, shopInfo])

  const categories = useMemo(() => {
    const categorySection = homeSections.find((section) => section.type === 'category')
    const homeCategories = sectionItems(categorySection)
    return apiCategories.length > 0 ? apiCategories : homeCategories
  }, [apiCategories, homeSections])

  const displayCategories = useMemo(() => [...categories].reverse(), [categories])

  const categoryPages = useMemo(() => {
    const pages = []
    for (let index = 0; index < displayCategories.length; index += 4) {
      pages.push(displayCategories.slice(index, index + 4))
    }
    return pages
  }, [displayCategories])

  const productSections = useMemo(() => homeSections.filter((section) => section.type === 'products'), [homeSections])
  const sliderSections = useMemo(() => homeSections.filter((section) => section.type === 'slider_banners'), [homeSections])
  const nativeBanners = useMemo(
    () => homeSections.filter((section) => section.type === 'native_banner'),
    [homeSections]
  )

  const cartItems = Object.values(cart)
  const cartTotal = cartItems.reduce((sum, line) => sum + Number(productPrice(line.product)) * line.qty, 0)
  const cartCount = cartItems.reduce((sum, line) => sum + line.qty, 0)
  const currencyCode = currencyFromShop(shopInfo)
  const price = (value) => currencyAmount(value, currencyCode)

  const handleLogout = () => {
    clearStoredCart(shopInfo)
    setCart({})
    clearAuthData()
    setMobileMenuOpen(false)
    router.push('/')
  }

  const goHome = () => {
    setActivePage('home')
    setPageTitle('')
    setMobileMenuOpen(false)
    setPageHistory([])
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const pageSnapshot = () => ({
    activePage,
    pageTitle,
    listProducts,
    orders,
    subCategories,
    selectedProduct,
    selectedReturnOrder,
    returnLines,
    returnReasonId,
    returnTypeId,
    returnTab,
    returnHistory,
    returnReasons,
  })

  const restorePage = (page) => {
    setActivePage(page.activePage)
    setPageTitle(page.pageTitle)
    setListProducts(page.listProducts)
    setOrders(page.orders || [])
    setSubCategories(page.subCategories)
    setSelectedProduct(page.selectedProduct)
    setSelectedReturnOrder(page.selectedReturnOrder || null)
    setReturnLines(page.returnLines || {})
    setReturnReasonId(page.returnReasonId || '')
    setReturnTypeId(page.returnTypeId || 1)
    setReturnTab(page.returnTab || 'orders')
    setReturnHistory(page.returnHistory || [])
    setReturnReasons(page.returnReasons || [])
    setPageLoading(false)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const navigateTo = (nextPage) => {
    setPageHistory((history) => [...history, pageSnapshot()])
    setActivePage(nextPage)
  }

  const goBack = () => {
    if (activePage === 'returns' && selectedReturnOrder) {
      setSelectedReturnOrder(null)
      setReturnLines({})
      setReturnSuccess('')
      setReturnErrors([])
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    if (activePage === 'returns' && returnTab === 'list') {
      setReturnTab('orders')
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    setPageHistory((history) => {
      const previous = history[history.length - 1]
      if (!previous) {
        goHome()
        return []
      }
      restorePage(previous)
      return history.slice(0, -1)
    })
  }

  const handleDetailTopbarAction = () => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 901px)').matches) {
      setMobileMenuOpen((current) => !current)
      return
    }

    goBack()
  }

  const addToCart = async (product, qtyToAdd = 1) => {
    let cartProduct = product
    const id = product?.id || product?.Item_Id
    if (id && shopInfo) {
      try {
        cartProduct = await fetchProductDetails(id, shopInfo.cont_name || shopInfo.country)
      } catch (detailError) {
        console.warn('Product detail API failed, using list item:', detailError)
      }
    }

    const key = cartKey(cartProduct)
    setCart((current) => ({
      ...current,
      [key]: {
        product: cartProduct,
        qty: (current[key]?.qty || 0) + Math.max(1, Number(qtyToAdd) || 1),
      },
    }))
  }

  const openQtyModal = (product) => {
    const factor = Math.max(1, Number(product?.factor) || 1)
    const existingQty = cart[cartKey(product)]?.qty || 0
    const draftQty = existingQty > 0 ? existingQty : productMinOrderQty(product)
    setQtyFactor(factor)
    setCartonDraft(Math.floor(draftQty / factor))
    setPieceDraft(draftQty % factor)
    setQtyProduct(product)
    setQtyModalOpen(true)
  }

  const confirmQtyModal = async () => {
    const carton = Math.max(0, Number(cartonDraft) || 0)
    const maxPiece = Math.max(0, qtyFactor - 1)
    const piece = Math.max(0, Math.min(maxPiece, Number(pieceDraft) || 0))
    const qty = carton * qtyFactor + piece
    const product = qtyProduct
    setQtyModalOpen(false)
    setQtyProduct(null)
    if (!product) return
    if (qty <= 0) {
      updateCartQty(cartKey(product), 0)
      return
    }

    let cartProduct = product
    const id = product?.id || product?.Item_Id
    if (id && shopInfo) {
      try {
        cartProduct = await fetchProductDetails(id, shopInfo.cont_name || shopInfo.country)
      } catch (detailError) {
        console.warn('Product detail API failed, using list item:', detailError)
      }
    }

    setCart((current) => ({
      ...current,
      [cartKey(cartProduct)]: {
        product: cartProduct,
        qty,
      },
    }))
  }

  const updateCartQty = (key, nextQty) => {
    setCart((current) => {
      const updated = { ...current }
      if (nextQty <= 0) {
        delete updated[key]
      } else if (updated[key]) {
        updated[key] = { ...updated[key], qty: nextQty }
      }
      return updated
    })
  }

  const setProductCartQty = (product, nextQty) => {
    const qty = Math.max(0, Number(nextQty) || 0)
    const key = cartKey(product)
    setCart((current) => {
      const updated = { ...current }
      if (qty <= 0) {
        delete updated[key]
      } else {
        updated[key] = {
          product: current[key]?.product || product,
          qty,
        }
      }
      return updated
    })
  }

  const openProductList = async (title, listId, seedProducts = []) => {
    navigateTo('products')
    setPageTitle(title)
    setListProducts(seedProducts)
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      if (listId) {
        const products = await fetchProductList(listId, shopInfo?.cont_name || shopInfo?.country)
        setListProducts(products)
      }
    } catch (loadError) {
      setError(loadError.message || 'Unable to load products')
    } finally {
      setPageLoading(false)
    }
  }

  const openCategory = async (category) => {
    navigateTo('categoryDetails')
    setPageTitle(category.category_name || category.name || 'Category')
    setSubCategories([])
    setListProducts([])
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      const details = await fetchCategoryDetails(category.id, shopInfo?.cont_name || shopInfo?.country)
      const subs = Array.isArray(details?.sub_category) ? details.sub_category : []
      setPageTitle(details?.category_name || category.category_name || 'Category')
      setSubCategories(subs)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load category')
    } finally {
      setPageLoading(false)
    }
  }

  const openSubCategory = async (subCategory) => {
    navigateTo('products')
    setPageTitle(subCategory.sub_category_name || 'Products')
    setListProducts([])
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      const products = await fetchProductList(subCategory.id, shopInfo?.cont_name || shopInfo?.country)
      setListProducts(products)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load products')
    } finally {
      setPageLoading(false)
    }
  }

  const openProductDetails = async (product) => {
    navigateTo('productDetails')
    setPageTitle('Product Details')
    setSelectedProduct(product)
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    const id = product?.id || product?.Item_Id
    if (!id || !shopInfo) {
      setPageLoading(false)
      return
    }

    try {
      const details = await fetchProductDetails(id, shopInfo.cont_name || shopInfo.country)
      setSelectedProduct(details || product)
    } catch (detailError) {
      console.warn('Product detail API failed, using list item:', detailError)
    } finally {
      setPageLoading(false)
    }
  }

  const openOrders = async () => {
    navigateTo('orders')
    setPageTitle('Orders')
    setOrders([])
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      const list = await fetchUserOrderDetails(userId(), shopInfo?.cont_name || shopInfo?.country)
      setOrders(list)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load orders')
    } finally {
      setPageLoading(false)
    }
  }

  const openReturns = async () => {
    navigateTo('returns')
    setPageTitle('Return')
    setOrders([])
    setSelectedReturnOrder(null)
    setReturnLines({})
    setReturnSuccess('')
    setReturnTab('orders')
    setReturnHistory([])
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      const contName = shopInfo?.cont_name || shopInfo?.country || 'ONE'
      const [list, history, reasons] = await Promise.all([
        fetchOrdersForGRV(contName, userId()),
        fetchReturnList(contName, userId()).catch((historyError) => {
          console.warn('Return list API failed:', historyError)
          return []
        }),
        fetchGrvReasons(contName).catch((reasonError) => {
          console.warn('GRV reason API failed:', reasonError)
          return []
        }),
      ])
      const normalizedReasons = reasons.map(normalizeGrvReason).filter((reason) => reason.id && reason.name)
      const mergedHistory = mergeReturnHistory(history, readStoredReturnHistory(shopInfo))
      setOrders(list)
      setReturnHistory(mergedHistory)
      if (normalizedReasons.length > 0) {
        setReturnReasons(normalizedReasons)
        setReturnReasonId(normalizedReasons[0].id)
      }
      saveStoredReturnHistory(shopInfo, mergedHistory)
    } catch (loadError) {
      setError(loadError.message || 'Unable to load return orders')
    } finally {
      setPageLoading(false)
    }
  }

  useEffect(() => {
    if (!shopInfo || chatbotEntryHandledRef.current) return
    const entry = localStorage.getItem('retail_chatbot_entry')
    if (!entry) return

    chatbotEntryHandledRef.current = true
    localStorage.removeItem('retail_chatbot_entry')
    if (entry === 'returns') {
      openReturns()
    } else {
      goHome()
    }
  }, [shopInfo])

  const selectReturnOrder = (order) => {
    const initialLines = {}
      ; (order.products || []).forEach((product) => {
        initialLines[productCode(product)] = {
          selected: false,
          qty: Math.min(1, Math.max(0, Number(product.ordd_qnty) || 0)),
        }
      })
    setSelectedReturnOrder(order)
    setReturnLines(initialLines)
    setReturnSuccess('')
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const updateReturnLine = (product, updates) => {
    const code = productCode(product)
    const maxQty = Math.max(0, Number(product.ordd_qnty) || 0)
    setReturnLines((current) => {
      const existing = current[code] || { selected: false, qty: maxQty > 0 ? 1 : 0 }
      const nextQty = updates.qty == null ? existing.qty : Math.max(0, Math.min(maxQty, Number(updates.qty) || 0))
      return {
        ...current,
        [code]: {
          ...existing,
          ...updates,
          qty: nextQty,
        },
      }
    })
  }

  const submitReturn = async () => {
    if (!selectedReturnOrder || returnSubmitting) return
    const selectedLines = (selectedReturnOrder.products || [])
      .map((product) => {
        const code = productCode(product)
        const line = returnLines[code] || {}
        return line.selected && Number(line.qty) > 0 ? { product_code: String(code), qty: Number(line.qty) } : null
      })
      .filter(Boolean)

    if (selectedLines.length === 0) {
      setError('Select at least one product and return quantity')
      return
    }

    if (!returnReasonId) {
      setError('Return reason not found')
      return
    }

    setReturnSubmitting(true)
    setReturnSuccess('')
    setError('')
    setReturnErrors([])
    try {
      const response = await submitGrvReturn({
        cont_name: shopInfo?.cont_name || shopInfo?.country || 'ONE',
        user_id: String(userId()),
        ordm_ornm: selectedReturnOrder.ordm_ornm,
        date: new Date().toISOString().slice(0, 10),
        line_data: selectedLines,
        reason_id: Number(returnReasonId),
        return_type: Number(returnTypeId),
      })
      const submittedProducts = (selectedReturnOrder.products || [])
        .map((product) => {
          const code = String(productCode(product))
          const line = selectedLines.find((item) => String(item.product_code) === code)
          return line
            ? {
              ...product,
              return_details_id: `${response?.data?.grv_id || Date.now()}_${code}`,
              rtdd_qnty: Number(line.qty),
              rtdd_uprc: productPrice(product),
              rtdd_amnt: Number(line.qty) * Number(productPrice(product)),
            }
            : null
        })
        .filter(Boolean)
      const submittedReturn = {
        id: response?.data?.grv_id || `${selectedReturnOrder.ordm_ornm}_${Date.now()}`,
        rtan_rtnm: response?.data?.grv_number || 'Pending',
        return_number: response?.data?.grv_number || 'Pending',
        rtan_date: new Date().toISOString().slice(0, 10),
        return_date: new Date().toISOString().slice(0, 10),
        ordm_ornm: selectedReturnOrder.ordm_ornm,
        rtan_amnt: submittedProducts.reduce((sum, product) => sum + Number(product.rtdd_amnt || 0), 0),
        rtan_icnt: submittedProducts.length,
        status_id: 1,
        products: submittedProducts,
      }
      const storedHistory = mergeReturnHistory([submittedReturn], returnHistory, readStoredReturnHistory(shopInfo))
      setReturnHistory(storedHistory)
      saveStoredReturnHistory(shopInfo, storedHistory)
      setReturnSuccess(response.message || 'Return submitted successfully')
      setReturnTab('list')
      setReturnLines({})
      setSelectedReturnOrder(null)
      setReturnErrors([])
      const history = await fetchReturnList(shopInfo?.cont_name || shopInfo?.country || 'ONE', userId()).catch(() => [])
      const mergedHistory = mergeReturnHistory(history, storedHistory)
      setReturnHistory(mergedHistory)
      saveStoredReturnHistory(shopInfo, mergedHistory)
    } catch (submitError) {
      const errorObj = submitError.errorData || {}
      if (errorObj.product_code) {
        setReturnErrors([{
          product_code: errorObj.product_code || 'Unknown',
          message: errorObj.message || submitError.message,
          available_qty: errorObj.available_qty || 0,
          request_qty: errorObj.request_qty || 0,
        }])
      } else {
        setError(submitError.message || 'Unable to submit return')
      }
    } finally {
      setReturnSubmitting(false)
    }
  }

  const userId = () => shopInfo?.id || shopInfo?.user_id || shopInfo?.retail_user_id || shopInfo?.site_code || ''

  const countryId = () => shopInfo?.cont_id || shopInfo?.country_id || shopInfo?.countryId || ''

  const buildOrderItems = () =>
    cartItems.map(({ product, qty }, index) => {
      const price = Number(productPrice(product))
      const oldPrice = Number(productOldPrice(product))
      const vatPercentage = Number(product?.vat_percentage) || 0
      const excPercentage = Number(product?.exc_percentage) || 0
      const amount = price * qty
      return {
        amount,
        exc_percentage: excPercentage,
        excise_amount: 0,
        factor: Number(product?.factor) || 1,
        free_is: 0,
        groupId: Number(product?.group_id) || 0,
        id: index + 1,
        min_order_qty: productMinOrderQty(product),
        netTotal: amount,
        priceId: Number(product?.price_id) || 0,
        product_code: String(productCode(product)),
        product_id: String(product?.id || product?.Item_Id || ''),
        productImageUrl: itemImage(product),
        product_name: productName(product),
        productOldPrice: Number.isFinite(oldPrice) ? oldPrice : 0,
        product_price: price,
        product_quantity: qty,
        promo_id: Number(product?.promo_id) || 0,
        vat_amount: 0,
        vat_percentage: vatPercentage,
      }
    })

  const placeOrder = async () => {
    if (cartItems.length === 0 || orderLoading) return

    setOrderLoading(true)
    setError('')
    try {
      const firstProduct = cartItems[0]?.product || {}
      const contName = shopInfo?.cont_name || shopInfo?.country
      const location = getRetailOrderLocationParams(contName)
      const orderItems = buildOrderItems()
      const payload = {
        user_id: String(userId()),
        country_id: String(countryId()),
        cont_name: location.cont_name,
        group_id: String(firstProduct?.group_id || orderItems[0]?.groupId || ''),
        price_id: String(firstProduct?.price_id || orderItems[0]?.priceId || ''),
        geo_lat: location.latitude,
        geo_lon: location.longitude,
        items: JSON.stringify(orderItems),
        delivery_date: '',
        total_amount: money(cartTotal),
        latitude: location.latitude,
        longitude: location.longitude,
        countryName: location.countryName,
        countryCode: location.countryCode,
        state: location.state,
        city: location.city,
        postalCode: location.postalCode,
        addressLine: location.addressLine,
      }
      const response = await storeOrder(payload)
      setConfirmOpen(false)
      setOrderSuccess(response)
      clearStoredCart(shopInfo)
      setCart({})
    } catch (orderError) {
      setError(orderError.message || 'Unable to place order')
    } finally {
      setOrderLoading(false)
    }
  }

  const handleProductSearch = async (event) => {
    event?.preventDefault()
    const text = searchText.trim()
    if (!text) return

    navigateTo('products')
    setPageTitle(`Search: ${text}`)
    setListProducts([])
    setPageLoading(true)
    setError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })

    try {
      const products = await fetchProductSearch(text, shopInfo?.cont_name || shopInfo?.country)
      setListProducts(products)
    } catch (loadError) {
      setError(loadError.message || 'Unable to search products')
    } finally {
      setPageLoading(false)
    }
  }

  const updateRowScrollState = (rowKey, row) => {
    if (!row) return
    const maxLeft = Math.max(0, row.scrollWidth - row.clientWidth)
    setRowScrollState((current) => {
      const next = {
        atStart: row.scrollLeft <= 15,
        atEnd: row.scrollLeft >= maxLeft - 15,
      }
      const previous = current[rowKey]
      if (previous?.atStart === next.atStart && previous?.atEnd === next.atEnd) {
        return current
      }
      return {
        ...current,
        [rowKey]: next,
      }
    })
  }

  const productCard = (product) => {
    const image = itemImage(product)
    const key = cartKey(product)
    const qty = cart[key]?.qty || 0
    const factor = Number(product?.factor) || 1

    return (
      <div
        className="product-card"
        key={`${key}-${productName(product)}`}
        onClick={() => openProductDetails(product)}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter') openProductDetails(product)
        }}
      >
        <div className="product-img">
          <ImageWithFallback src={image} alt={productName(product)} />
        </div>
        <button
          className={`add-plus ${qty > 0 ? 'in-cart' : ''}`}
          onClick={(event) => {
            event.stopPropagation()
            openQtyModal(product)
          }}
          aria-label={`Add ${productName(product)}`}
        >
          {qty > 0 ? `${qty}/${factor}` : '+'}
        </button>
        <div className="price">
          <div className="new-price">{price(productPrice(product))}</div>
          <div className="old-price">{price(productOldPrice(product))}</div>
        </div>
        <div className="product-name">{productName(product)}</div>
      </div>
    )
  }

  const categoryCard = (category) => {
    const image = itemImage(category)
    return (
      <button className="category-card" key={category.id || category.category_code} onClick={() => openCategory(category)}>
        <ImageWithFallback src={image} alt={category.category_name || 'Category'} className="category-image" />
      </button>
    )
  }

  const bannerBlock = (section) => {
    const items = sectionItems(section)
    const rendered = items.map((item) => {
      const image = itemImage(item)
      if (!image) return null
      return <img className="native-banner" src={image} alt={item.title || section.type || 'Banner'} key={`${section.id}-${image}`} loading="lazy" />
    })
    const hasMoreThanOne = rendered.filter(Boolean).length > 1
    if (!hasMoreThanOne) return rendered
    return <div className="native-banner-grid">{rendered}</div>
  }

  const sliderBlock = (section) => {
    const items = sectionItems(section)
    const validItems = items.filter((item) => itemImage(item))
    if (validItems.length === 0) return null

    return (
      <div className="banner-slider" aria-label="Promotional banners">
        <div className="banner-track" ref={sliderTrackRef}>
          {validItems.map((item, index) => (
            <div className="banner-slide" key={`${section.id}-${index}`}>
              <img src={itemImage(item)} alt={item.title || 'Banner'} loading="lazy" />
            </div>
          ))}
        </div>
        <div className="banner-dots" aria-hidden="true">
          {validItems.map((_, index) => (
            <span className={`dot ${index === sliderIndex ? 'active' : ''}`} key={index}></span>
          ))}
        </div>
      </div>
    )
  }

  useEffect(() => {
    const section = sliderSections[0]
    const items = sectionItems(section)
    const validItems = items.filter((item) => itemImage(item))
    if (!section || validItems.length <= 1) return

    const interval = setInterval(() => {
      setSliderIndex((current) => {
        const next = (current + 1) % validItems.length
        const track = sliderTrackRef.current
        if (track && track.clientWidth) {
          track.scrollTo({ left: next * track.clientWidth, behavior: 'smooth' })
        }
        return next
      })
    }, 3000)

    return () => clearInterval(interval)
  }, [sliderSections])

  useEffect(() => {
    if (activePage !== 'home') return
    const timeout = setTimeout(() => {
      document.querySelectorAll('.desktop-product-slider .product-row[data-row-key]').forEach((row) => {
        updateRowScrollState(row.dataset.rowKey, row)
      })
    }, 0)

    return () => clearTimeout(timeout)
  }, [activePage, productSections])

  if (loading) {
    return <DashboardSkeleton />
  }

  return (
    <div className="dashboard-shell">
      {/* no fake mobile status bar */}

      <div className="app">
        <aside className={`sidebar ${mobileMenuOpen ? 'open' : ''}`}>
          <div className="brand">
            <div className="brand-icon brand-home-icon" aria-hidden="true"></div>
            <div>
              <h2>{shopInfo?.site_name || 'Unknown Shop'}</h2>
              <span>Shop Code: {shopInfo?.site_code}</span>
            </div>
          </div>

          <div className="menu-label">Navigation</div>
          <button className={`menu-item ${activePage === 'home' ? 'active' : ''}`} onClick={goHome}>
            <i className="fa-solid fa-house"></i> Home
          </button>
          <button className={`menu-item ${activePage === 'categories' ? 'active' : ''}`} onClick={() => { navigateTo('categories'); setMobileMenuOpen(false) }}>
            <i className="fa-solid fa-table-cells-large"></i> Categories
          </button>
          <button className={`menu-item ${activePage === 'orders' ? 'active' : ''}`} onClick={() => { openOrders(); setMobileMenuOpen(false) }}>
            <i className="fa-solid fa-clipboard-list"></i> Orders
          </button>
          <button className={`menu-item ${activePage === 'returns' ? 'active' : ''}`} onClick={() => { openReturns(); setMobileMenuOpen(false) }}>
            <i className="fa-solid fa-rotate-left"></i> Return
          </button>

          <div className="menu-label">Account</div>
          <button className="menu-item" onClick={handleLogout}>
            <i className="fa-solid fa-right-from-bracket"></i> Logout
          </button>
        </aside>

        <main className="main">
          {/*================================ Header section ===================================== */}
          <header className={`topbar ${activePage !== 'home' ? 'detail-topbar' : ''}`}>
            {activePage === 'home' ? (
              <>
                <button
                  type="button"
                  className="mobile-menu"
                  onClick={() => setMobileMenuOpen((current) => !current)}
                  aria-label="Open menu"
                  aria-expanded={mobileMenuOpen}
                >
                  <span></span>
                  <span></span>
                  <span></span>
                </button>
                <div className="shop-code">{shopInfo?.site_name}</div>
                <form className="search" onSubmit={handleProductSearch}>
                  <i className="fa-solid fa-magnifying-glass"></i>
                  <input
                    type="search"
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                    placeholder="Search product, category, brand..."
                  />
                </form>
                <div className="top-icons">
                  <button className="icon-btn search-top-btn" type="button" onClick={handleProductSearch} aria-label="Search"></button>
                  <button className="icon-btn orders-top-btn" type="button" onClick={openOrders} aria-label="Orders"></button>
                  <button className="icon-btn cart-top-btn" type="button" onClick={() => navigateTo('checkout')} aria-label="Cart">
                    {cartCount > 0 ? <span className="badge">{cartCount}</span> : null}
                  </button>
                </div>
              </>
            ) : (
              <>
                <button className="back-btn detail-menu-btn" onClick={handleDetailTopbarAction} aria-label="Open menu or go back">
                  <span aria-hidden="true">←</span>
                </button>
                <div className="detail-title">{activePage === 'checkout' ? 'Checkout' : pageTitle || 'Categories'}</div>
              </>
            )}
          </header>

          {error ? <div className="api-error">{error}</div> : null}

          <div className="content-wrap">
            {activePage === 'home' && (
              <>
                <section className="section category-section">
                  <div className="category-row">
                    {categoryPages.map((page, index) => (
                      <div className="category-slide" key={`category-slide-${index}`}>
                        {page.map(categoryCard)}
                      </div>
                    ))}
                  </div>
                  <button className="center-title" type="button" onClick={() => navigateTo('categories')}>
                    All Categories
                  </button>
                </section>

                {productSections.map((section, index) => {
                  const title = section?.data?.title || ''
                  const lower = String(title).toLowerCase()
                  const afterBanner = lower.includes('offer') ? nativeBanners[0] : lower.includes('popular') ? nativeBanners[1] : null
                  const afterSlider = lower.includes('popular') ? sliderSections[0] : null
                  const sectionKey = section.id || section.data?.title || `product-section-${index}`

                  return (
                    <Fragment key={sectionKey}>
                      <section className="section">
                        <div className="section-head">
                          <h2 className="section-title">{section.data?.title || 'Products'}</h2>
                          <button
                            className="view-more"
                            onClick={() =>
                              openProductList(section.data?.title || 'Products', section.data?.redirect_id, sectionItems(section))
                            }
                          >
                            View More
                          </button>
                        </div>
                        <div className="desktop-product-slider">
                          <button
                            className={`desktop-row-arrow desktop-row-prev ${rowScrollState[section.id || title]?.atStart === false ? '' : 'hidden'}`}
                            onClick={(event) => {
                              const row = event.currentTarget.parentElement?.querySelector('.product-row')
                              row?.scrollBy({ left: -row.clientWidth, behavior: 'smooth' })
                              setTimeout(() => updateRowScrollState(section.id || title, row), 320)
                            }}
                            aria-label="Previous products"
                          >
                            <i className="fa-solid fa-chevron-left"></i>
                          </button>
                          <div
                            className="product-row"
                            data-row-key={section.id || title}
                            onScroll={(event) => updateRowScrollState(section.id || title, event.currentTarget)}
                          >
                            {sectionItems(section).map(productCard)}
                          </div>
                          <button
                            className={`desktop-row-arrow desktop-row-next ${rowScrollState[section.id || title]?.atEnd ? 'hidden' : ''}`}
                            onClick={(event) => {
                              const row = event.currentTarget.parentElement?.querySelector('.product-row')
                              row?.scrollBy({ left: row.clientWidth, behavior: 'smooth' })
                              setTimeout(() => updateRowScrollState(section.id || title, row), 320)
                            }}
                            aria-label="Next products"
                          >
                            <i className="fa-solid fa-chevron-right"></i>
                          </button>
                        </div>
                      </section>
                      {afterBanner ? <section className="section">{bannerBlock(afterBanner)}</section> : null}
                      {afterSlider ? <section className="section slider-section">{sliderBlock(afterSlider)}</section> : null}
                    </Fragment>
                  )
                })}
              </>
            )}

            {activePage === 'categories' && (
              <section className="category-page-row">{displayCategories.map(categoryCard)}</section>
            )}

            {activePage === 'categoryDetails' && (
              <>
                {subCategories.length > 0 ? (
                  <section className="sub-category-row">
                    {subCategories.map((item) => (
                      <button className="sub-category-card" key={item.id} onClick={() => openSubCategory(item)}>
                        <ImageWithFallback src={itemImage(item)} alt={item.sub_category_name} className="sub-category-image" />
                        {/*<span>{item.sub_category_name}</span>*/}
                      </button>
                    ))}
                  </section>
                ) : !pageLoading ? (
                  <EmptyProducts />
                ) : null}
                {pageLoading ? <ProductSkeleton /> : null}
              </>
            )}

            {activePage === 'products' && (
              pageLoading ? (
                <ProductSkeleton />
              ) : listProducts.length > 0 ? (
                <section className="grid-products">{listProducts.map(productCard)}</section>
              ) : (
                <EmptyProducts />
              )
            )}

            {activePage === 'productDetails' && selectedProduct ? (
              <ProductDetails
                product={selectedProduct}
                qty={cart[cartKey(selectedProduct)]?.qty || 0}
                factor={Math.max(1, Number(selectedProduct?.factor) || 1)}
                minOrderQty={productMinOrderQty(selectedProduct)}
                currencyCode={currencyCode}
                onMinus={() => {
                  setProductCartQty(selectedProduct, (cart[cartKey(selectedProduct)]?.qty || 0) - 1)
                }}
                onPlus={() => {
                  setProductCartQty(selectedProduct, (cart[cartKey(selectedProduct)]?.qty || 0) + 1)
                }}
                onQtyClick={() => openQtyModal(selectedProduct)}
                onBuy={() => {
                  if ((cart[cartKey(selectedProduct)]?.qty || 0) > 0) {
                    navigateTo('checkout')
                  } else {
                    openQtyModal(selectedProduct)
                  }
                }}
              />
            ) : null}

            {activePage === 'checkout' && (
              <section className="checkout-page">
                {cartItems.length === 0 ? (
                  <div className="empty-cart">No items in cart</div>
                ) : (
                  cartItems.map(({ product, qty }) => {
                    const key = cartKey(product)
                    return (
                      <div className="checkout-item" key={key}>
                        <div className="checkout-image">
                          <ImageWithFallback src={itemImage(product)} alt={productName(product)} loading="eager" />
                        </div>
                        <div className="checkout-info">
                          <button className="remove-line" onClick={() => updateCartQty(key, 0)} aria-label="Remove item">×</button>
                          <h3>{productName(product)}</h3>
                          <div className="checkout-price">
                            <span>{price(productPrice(product))}</span>
                            <del>{price(productOldPrice(product))}</del>
                          </div>
                          <p>Total: {price(Number(productPrice(product)) * qty)}</p>
                          <p>Net Total: {price(Number(productPrice(product)) * qty)} <small>(Including Excise & VAT)</small></p>
                          <div className="qty-pill">
                            <button onClick={() => updateCartQty(key, qty - 1)}>−</button>
                            <strong>{qty}/{product.factor || 1}</strong>
                            <button onClick={() => updateCartQty(key, qty + 1)}>+</button>
                          </div>
                        </div>
                      </div>
                    )
                  })
                )}
              </section>
            )}

            {activePage === 'checkout' && cartCount > 0 ? (
              <div className="checkout-actions-desktop">
                <button className="checkout-place" onClick={() => setConfirmOpen(true)}>
                  <span>
                    <i className="fa-solid fa-bag-shopping"></i> Place Order
                  </span>
                  <strong>{price(cartTotal)}</strong>
                </button>
              </div>
            ) : null}

            {activePage === 'orders' && (
              pageLoading ? <ProductSkeleton /> : <OrdersPage orders={orders} currencyCode={currencyCode} />
            )}

            {activePage === 'returns' && (
              pageLoading ? (
                <ProductSkeleton />
              ) : (
                <ReturnPage
                  orders={orders}
                  selectedOrder={selectedReturnOrder}
                  returnLines={returnLines}
                  reasonId={returnReasonId}
                  returnType={returnTypeId}
                  reasons={returnReasons}
                  damageTypes={grvDamageTypes(shopInfo?.module_type)}
                  returnErrors={returnErrors}
                  submitting={returnSubmitting}
                  success={returnSuccess}
                  activeTab={returnTab}
                  returnHistory={returnHistory}
                  currencyCode={currencyCode}
                  onTabChange={setReturnTab}
                  onSelectOrder={selectReturnOrder}
                  onBackToOrders={() => setSelectedReturnOrder(null)}
                  onUpdateLine={updateReturnLine}
                  onReasonChange={setReturnReasonId}
                  onTypeChange={setReturnTypeId}
                  onSubmit={submitReturn}
                />
              )
            )}
          </div>
        </main>

        <div
          className={`mobile-menu-backdrop ${mobileMenuOpen ? 'open' : ''}`}
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        ></div>
        <aside className={`mobile-drawer ${mobileMenuOpen ? 'open' : ''}`} aria-hidden={!mobileMenuOpen}>
          <div className="mobile-drawer-head">
            <div className="mobile-home-icon" aria-hidden="true"></div>
            <strong>{shopInfo?.site_name || 'Shop'}</strong>
          </div>
          <button className="mobile-drawer-item" onClick={goHome}>
            <span className="drawer-home-icon" aria-hidden="true"></span>
            Home
          </button>
          <button className="mobile-drawer-item" onClick={() => { openReturns(); setMobileMenuOpen(false) }}>
            <svg className="drawer-return-icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 4v6h-6" />
              <path d="M19.35 12.9a7.5 7.5 0 1 1-2.2-6.25L20 10" />
            </svg>
            Return
          </button>
          <button className="mobile-drawer-item" onClick={handleLogout}>
            <span className="drawer-logout-icon" aria-hidden="true"></span>
            Logout
          </button>
        </aside>

        {cartCount > 0 ? (
          <aside className="rightbar">
            <div className="cart-box">
              <h3>My Cart</h3>
              {cartItems.map(({ product, qty }) => {
                const key = cartKey(product)
                return (
                  <div className="cart-item" key={key}>
                    <ImageWithFallback src={itemImage(product)} alt={productName(product)} />
                    <div>
                      <h4>{productName(product)}</h4>
                      <span>{qty} × {price(productPrice(product))}</span>
                      <div className="cart-stepper" aria-label="Quantity">
                        <button onClick={() => updateCartQty(key, qty - 1)} aria-label="Minus">−</button>
                        <b>{qty}</b>
                        <button onClick={() => addToCart(product, 1)} aria-label="Plus">+</button>
                      </div>
                    </div>
                    <button className="cart-remove" onClick={() => updateCartQty(key, 0)} aria-label="Remove from cart">
                      ×
                    </button>
                  </div>
                )
              })}
              <button className="checkout" onClick={() => navigateTo('checkout')}>Checkout {price(cartTotal)}</button>
              <button className="place-order-desktop" onClick={() => { navigateTo('checkout'); setConfirmOpen(true) }}>
                Place Order
              </button>
            </div>
          </aside>
        ) : null}
      </div>

      {cartCount > 0 && activePage !== 'checkout' && activePage !== 'productDetails' ? (
        <button className="floating-checkout" onClick={() => navigateTo('checkout')}>
          <span>{activePage === 'home' ? 'Checkout' : 'Checkout'}</span>
          <strong>{price(cartTotal)}</strong>
        </button>
      ) : null}

      {activePage === 'checkout' && cartCount > 0 ? (
        <button className="place-order" onClick={() => setConfirmOpen(true)}>
          <span><i className="fa-solid fa-bag-shopping"></i> Place Order</span>
          <strong>{price(cartTotal)}</strong>
        </button>
      ) : null}

      {confirmOpen ? (
        <div className="modal-backdrop">
          <div className="confirm-modal">
            <div className="confirm-icon"><i className="fa-solid fa-info"></i></div>
            <h2>Confirm Order!</h2>
            <p>Are you sure want to place order with Cash on Delivery?</p>
            <div className="confirm-actions">
              <button onClick={() => setConfirmOpen(false)} disabled={orderLoading}>No</button>
              <button onClick={placeOrder} disabled={orderLoading}>{orderLoading ? 'Please wait...' : 'Yes'}</button>
            </div>
          </div>
        </div>
      ) : null}

      {orderSuccess ? (
        <div className="modal-backdrop success-backdrop">
          <div className="order-success-modal">
            <div className="success-top">
              <div className="success-check" aria-hidden="true"></div>
            </div>
            <div className="success-body">
              <h2>Success</h2>
              <p>
                Order Stored Successfully,<br />
                Please keep this order number<br />
                for further processing :
              </p>
              <strong>{orderSuccess.order_id}</strong>
              <button
                onClick={() => {
                  setOrderSuccess(null)
                  goHome()
                }}
              >
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {qtyModalOpen ? (
        <div className="modal-backdrop">
          <div className="qty-modal">
            <button className="qty-close" onClick={() => setQtyModalOpen(false)} aria-label="Close">
              ×
            </button>
            <h2>Update Quantity</h2>
            <label className="qty-field">
              <span>Carton</span>
              <input
                type="number"
                min={0}
                value={cartonDraft}
                onChange={(e) => setCartonDraft(e.target.value)}
              />
            </label>
            <label className="qty-field">
              <span>Piece</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, qtyFactor - 1)}
                value={pieceDraft}
                onChange={(e) => setPieceDraft(e.target.value)}
              />
            </label>
            <div className="qty-actions">
              <button className="qty-cancel" onClick={() => setQtyModalOpen(false)}>Cancel</button>
              <button className="qty-ok" onClick={confirmQtyModal}>Ok</button>
            </div>
          </div>
        </div>
      ) : null}

      {activePage !== 'productDetails' ? (
        <div className={`mobile-bottom ${cartCount > 0 && activePage !== 'checkout' ? 'with-floating-checkout' : ''}`}>
          <nav className="bottom-nav">
            <button className={`bottom-item ${activePage === 'home' ? 'active' : ''}`} onClick={goHome} aria-label="Home">
              <span className="bottom-icon bottom-icon-home" aria-hidden="true"></span>
              <span>Home</span>
            </button>
            <button
              className={`bottom-item ${activePage === 'categories' || activePage === 'categoryDetails' ? 'active' : ''}`}
              onClick={() => navigateTo('categories')}
              aria-label="Categories"
            >
              <span className="bottom-icon bottom-icon-categories" aria-hidden="true"></span>
              <span>Categories</span>
            </button>
            <button className={`bottom-item ${activePage === 'orders' ? 'active' : ''}`} onClick={openOrders} aria-label="Orders">
              <span className="bottom-icon bottom-icon-orders" aria-hidden="true"></span>
              <span>Orders</span>
            </button>
          </nav>
        </div>
      ) : null}
    </div>
  )
}

function OrdersPage({ orders, currencyCode = 'BDT' }) {
  const price = (value) => currencyAmount(value, currencyCode)

  if (!orders.length) {
    return <div className="empty-cart">No orders found</div>
  }

  return (
    <section className="orders-page">
      {orders.map((order) => (
        <article className="order-card" key={order.id || order.ordm_ornm}>
          <div className="order-card-head">
            <div>
              <h3>{order.ordm_ornm}</h3>
              <p>Order date: {order.ordm_date} | Delivery date: {order.delivery_date || order.ordm_drdt}</p>
            </div>
            <span className={`order-status status-${String(order.status || '').toLowerCase()}`}>
              {order.status || 'N/A'}
            </span>
          </div>
          <div className="order-summary">
            <span>Items: {order.ordm_icnt || order.products?.length || 0}</span>
            <strong>{price(order.ordm_amnt)}</strong>
          </div>
          <div className="order-products">
            {(order.products || []).map((product) => (
              <div className="order-product" key={product.order_details_id || product.id}>
                <div className="order-product-img">
                  <ImageWithFallback src={itemImage(product)} alt={productName(product)} />
                </div>
                <div>
                  <h4>{productName(product)}</h4>
                  <p>Code: {productCode(product)}</p>
                  <span>{product.ordd_qnty || 0} x {price(productPrice(product))}</span>
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}
    </section>
  )
}

function ReturnPage({
  orders,
  selectedOrder,
  returnLines,
  reasonId,
  returnType,
  reasons = [],
  damageTypes = grvDamageTypesByModule[1],
  returnErrors = [],
  submitting,
  success,
  activeTab = 'orders',
  returnHistory = [],
  currencyCode = 'BDT',
  onTabChange,
  onSelectOrder,
  onBackToOrders,
  onUpdateLine,
  onReasonChange,
  onTypeChange,
  onSubmit,
}) {
  const price = (value) => currencyAmount(value, currencyCode)

  if (!selectedOrder) {
    return (
      <section className="return-page">
        <div className="return-tabs" role="tablist" aria-label="Return views">
          <button
            type="button"
            className={activeTab === 'orders' ? 'active' : ''}
            onClick={() => onTabChange('orders')}
          >
            Delivered Orders
          </button>
          <button
            type="button"
            className={activeTab === 'list' ? 'active' : ''}
            onClick={() => onTabChange('list')}
          >
            Return History
          </button>
        </div>
        <div className="return-hero">
          <div>
            <span>{activeTab === 'list' ? 'Return History' : 'Delivered order history'}</span>
            <h2>{activeTab === 'list' ? 'Return list' : 'Select an order'}</h2>
            <p>
              {activeTab === 'list'
                ? 'Review submitted returns and returned products.'
                : 'Choose an order number, then select products for return.'}
            </p>
          </div>
          {activeTab === 'list' ? (
            <ReturnIcon className="return-hero-icon" />
          ) : (
            <OrderIcon className="return-hero-icon" />
          )}
        </div>
        {success ? <div className="return-success">{success}</div> : null}
        {activeTab === 'list' ? (
          <ReturnHistoryList returns={returnHistory} currencyCode={currencyCode} />
        ) : !orders.length ? (
          <div className="empty-cart">No orders found</div>
        ) : (
          <div className="return-order-list">
            {orders.map((order) => (
              <button
                className="return-order-card"
                key={order.id || order.ordm_ornm}
                type="button"
                onClick={() => onSelectOrder(order)}
              >
                <div>
                  <strong>{order.ordm_ornm}</strong>
                  <span>{order.ordm_date} | {order.ordm_icnt || order.products?.length || 0} items</span>
                </div>
                <b>{price(order.ordm_amnt)}</b>
                <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
              </button>
            ))}
          </div>
        )}
      </section>
    )
  }

  const selectedCount = (selectedOrder.products || []).filter((product) => {
    const line = returnLines[productCode(product)] || {}
    return line.selected && Number(line.qty) > 0
  }).length
  const errorByCode = returnErrors.reduce((acc, item) => {
    acc[String(item.product_code)] = item
    return acc
  }, {})
  const selectedReturnProducts = (selectedOrder.products || [])
    .map((product) => {
      const code = String(productCode(product))
      const line = returnLines[code] || {}
      return line.selected && Number(line.qty) > 0
        ? {
          product,
          code,
          qty: Number(line.qty),
          error: errorByCode[code],
        }
        : null
    })
    .filter(Boolean)

  return (
    <section className="return-page return-detail">
      <div className="return-detail-head">
        <button type="button" onClick={onBackToOrders} aria-label="Back to return orders">
          <OrderIcon className="menu-icon" />
        </button>
        <div>
          <span>Order Number</span>
          <h2>{selectedOrder.ordm_ornm}</h2>
          <p>{selectedOrder.ordm_date} | {price(selectedOrder.ordm_amnt)}</p>
        </div>
      </div>

      <div className="return-config">
        <label>
          <span>Damage type</span>
          <select value={returnType} onChange={(event) => onTypeChange(event.target.value)}>
            {damageTypes.map((type) => (
              <option key={type.id} value={type.id}>{type.name}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Reason</span>
          <select value={reasonId} onChange={(event) => onReasonChange(event.target.value)}>
            {reasons.map((reason) => (
              <option key={reason.id} value={reason.id}>{reason.name}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="return-products">
        {(selectedOrder.products || []).map((product) => {
          const code = productCode(product)
          const line = returnLines[code] || {}
          const maxQty = Math.max(0, Number(product.ordd_qnty) || 0)
          return (
            <article className={`return-product ${line.selected ? 'selected' : ''}`} key={product.order_details_id || code}>
              <label className="return-check">
                <input
                  type="checkbox"
                  checked={Boolean(line.selected)}
                  onChange={(event) => onUpdateLine(product, { selected: event.target.checked })}
                />
                <span></span>
              </label>
              <div className="return-product-img">
                <ImageWithFallback src={itemImage(product)} alt={productName(product)} />
              </div>
              <div className="return-product-info">
                <h3>{productName(product)}</h3>
                <p>Code: {code}</p>
                <small>Ordered: {maxQty} x {price(productPrice(product))}</small>
              </div>
              <label className="return-qty">
                <span>Return qty</span>
                <input
                  type="number"
                  min={0}
                  max={maxQty}
                  value={line.qty ?? 0}
                  onChange={(event) => onUpdateLine(product, { qty: event.target.value })}
                  disabled={!line.selected}
                />
              </label>
            </article>
          )
        })}
      </div>

      <div className="return-submit-bar">
        <span>{selectedCount} product selected</span>
        <button type="button" onClick={onSubmit} disabled={submitting || selectedCount === 0 || reasons.length === 0}>
          {submitting ? 'Submitting...' : 'Submit Return'}
        </button>
      </div>

      <div className="return-selected-list">
        <div className="return-selected-head">
          <div>
            <span>Return List</span>
            <h3>Selected products</h3>
          </div>
          <b>{selectedReturnProducts.length}</b>
        </div>
        {selectedReturnProducts.length === 0 ? (
          <p className="return-selected-empty">No product selected for return</p>
        ) : (
          <div className="return-selected-items">
            {selectedReturnProducts.map(({ product, code, qty, error }) => (
              <article className={`return-selected-item ${error ? 'has-error' : ''}`} key={code}>
                <div>
                  <strong>{productName(product)}</strong>
                  <span>Code: {code}</span>
                </div>
                <b>Qty: {qty}</b>
                {error ? (
                  <p>
                    {error.message || 'Unable to return this product'}.
                    Available: {error.available_qty ?? 0}, Requested: {error.request_qty ?? qty}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function ReturnHistoryList({ returns, currencyCode = 'BDT' }) {
  const price = (value) => currencyAmount(value, currencyCode)

  if (!returns.length) {
    return <div className="empty-cart">No return found</div>
  }

  return (
    <div className="return-history-list">
      {returns.map((item) => (
        <article className="return-history-card" key={item.id || item.return_number || item.rtan_rtnm}>
          <div className="return-history-head">
            <div>
              <strong>{item.return_number || item.rtan_rtnm}</strong>
              <span>Order: {item.ordm_ornm || 'N/A'} | Date: {item.return_date || item.rtan_date || 'N/A'}</span>
            </div>
            <b>{price(item.rtan_amnt)}</b>
          </div>
          <div className="return-history-products">
            {(item.products || []).map((product) => (
              <div className="return-history-product" key={product.return_details_id || product.id || productCode(product)}>
                <div className="return-product-img">
                  <ImageWithFallback src={itemImage(product)} alt={productName(product)} />
                </div>
                <div>
                  <h4>{productName(product)}</h4>
                  <p>Code: {productCode(product)}</p>
                  <span>{product.rtdd_qnty || product.ordd_qnty || 0} x {price(productPrice(product))}</span>
                </div>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  )
}

function ProductDetails({ product, qty, factor, minOrderQty, currencyCode = 'BDT', onMinus, onPlus, onQtyClick, onBuy }) {
  const image = itemImage(product)
  const displayQty = qty > 0 ? String(qty) : `0/${minOrderQty || 1}`
  const price = (value) => currencyAmount(value, currencyCode)

  return (
    <section className="product-detail-page">
      <h1>{productName(product)}</h1>
      <div className="product-detail-image">
        <ImageWithFallback src={image} alt={productName(product)} loading="eager" />
      </div>
      <div className="product-detail-meta">
        <div className="detail-price">
          <span>{price(productPrice(product))}</span>
          <del>{price(productOldPrice(product))}</del>
        </div>
        {productCode(product) ? <div className="detail-code">Code: {productCode(product)}</div> : null}
      </div>
      <div className="detail-qty-card">
        <h2>Quantity</h2>
        <div className="detail-stepper">
          <button className="detail-minus" onClick={onMinus} aria-label="Decrease quantity">-</button>
          <button className="detail-qty-value" onClick={onQtyClick} aria-label="Edit quantity">{displayQty}</button>
          <button className="detail-plus" onClick={onPlus} aria-label="Update quantity">+</button>
        </div>
      </div>
      <button className="buy-now" onClick={onBuy}>Buy Now</button>
    </section>
  )
}

function EmptyProducts() {
  return (
    <section className="empty-products" aria-live="polite">
      <div className="empty-visual" aria-hidden="true">
        <svg className="empty-trail" viewBox="0 0 120 128" focusable="false">
          <path d="M58 102 C34 80, 65 65, 86 60 C116 53, 103 20, 61 18" />
        </svg>
        <div className="empty-box">
          <span className="box-flap flap-left"></span>
          <span className="box-flap flap-right"></span>
          <span className="box-flap flap-back"></span>
          <span className="box-body box-left"></span>
          <span className="box-body box-right"></span>
        </div>
        <div className="empty-bee">
          <span className="bee-wing wing-left"></span>
          <span className="bee-wing wing-right"></span>
          <span className="bee-body"></span>
        </div>
      </div>
      <h2>No Products found !</h2>
    </section>
  )
}

function ProductSkeleton() {
  return (
    <section className="grid-products skeleton-grid">
      {Array.from({ length: 15 }).map((_, index) => (
        <div className="skeleton-card" key={index}></div>
      ))}
    </section>
  )
}

function DashboardSkeleton() {
  return (
    <div className="dashboard-shell loading-shell">
      <div className="loading-status">
        <span></span>
        <span></span>
      </div>
      <header className="loading-topbar">
        <span className="loading-menu"></span>
        <span className="loading-code"></span>
        <span className="loading-search"></span>
      </header>
      <main className="loading-content">
        <div className="skeleton-line skeleton-line-top"></div>
        <div className="skeleton-category-grid">
          {Array.from({ length: 4 }).map((_, index) => (
            <div className="skeleton-category" key={index}></div>
          ))}
        </div>
        <div className="skeleton-line"></div>
        <div className="skeleton-product-grid">
          {Array.from({ length: 6 }).map((_, index) => (
            <div className="skeleton-product" key={index}></div>
          ))}
        </div>
        <div className="skeleton-line"></div>
        <div className="skeleton-product-grid">
          {Array.from({ length: 3 }).map((_, index) => (
            <div className="skeleton-product" key={index}></div>
          ))}
        </div>
      </main>
      <div className="mobile-bottom">
        <nav className="bottom-nav">
          <button className="bottom-item active" aria-label="Home">
            <span className="bottom-icon bottom-icon-home" aria-hidden="true"></span>
            <span>Home</span>
          </button>
          <button className="bottom-item" aria-label="Categories">
            <span className="bottom-icon bottom-icon-categories" aria-hidden="true"></span>
            <span>Categories</span>
          </button>
          <button className="bottom-item" aria-label="Orders">
            <span className="bottom-icon bottom-icon-orders" aria-hidden="true"></span>
            <span>Orders</span>
          </button>
        </nav>
      </div>
    </div>
  )
}
