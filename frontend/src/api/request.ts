import axios, { type AxiosError } from 'axios'
import { message } from 'antd'
import { TOKEN_KEY } from '@/utils/constants'

// 开启 Mock 模式（在后端未准备好时设为 true）
export const USE_MOCK = true

const baseURL = import.meta.env.VITE_API_BASE_URL ?? ''

export const request = axios.create({
  baseURL,
  timeout: 60000,
  headers: {
    'Content-Type': 'application/json',
  },
})

request.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

request.interceptors.response.use(
  (res) => res,
  (err: AxiosError<{ detail?: string | { msg?: string }[] }>) => {
    const status = err.response?.status
    const detail = err.response?.data?.detail

    let msg = '请求失败，请稍后重试'
    if (typeof detail === 'string') msg = detail
    else if (Array.isArray(detail) && detail[0]?.msg) msg = detail[0].msg

    if (status === 401) {
      localStorage.removeItem(TOKEN_KEY)
      msg = '登录已过期，请重新登录'
      window.location.href = '/login'
    }

    message.error(msg)
    return Promise.reject(err)
  }
)
