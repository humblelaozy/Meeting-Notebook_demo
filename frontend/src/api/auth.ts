import { request } from './request'
import type { LoginResult } from '@/types'
import { MOCK_TOKEN, MOCK_USER, delay } from './mock'

export interface LoginParams {
  username: string
  password: string
}

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export async function login(data: LoginParams) {
  if (USE_MOCK) {
    await delay(1000) // 模拟网络延迟
    if (data.username === 'admin' && data.password === '123456') {
      return {
        data: {
          token: MOCK_TOKEN,
          user: MOCK_USER
        }
      } as any
    }
    return Promise.reject({ response: { data: { detail: '用户名或密码错误' } } })
  }
  return request.post<LoginResult>('/auth/login', data)
}
