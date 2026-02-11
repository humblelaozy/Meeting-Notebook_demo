import { request } from './request'
import type {
  Minutes,
  MinutesListItem,
  PaginatedResponse,
  MinutesStatusResponse,
} from '@/types'
import { MOCK_MINUTES_LIST, MOCK_MINUTES_DETAIL, delay } from './mock'

export interface MinutesListParams {
  page?: number
  page_size?: number
}

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export async function getMinutesList(params: MinutesListParams = {}) {
  if (USE_MOCK) {
    await delay(500)
    return {
      data: {
        items: MOCK_MINUTES_LIST,
        total: MOCK_MINUTES_LIST.length,
        page: params.page || 1,
        page_size: params.page_size || 10
      }
    } as any
  }
  return request.get<PaginatedResponse<MinutesListItem>>('/minutes', {
    params: { page: 1, page_size: 10, ...params },
  })
}

export async function getMinutesById(id: number | string) {
  if (USE_MOCK) {
    await delay(500)
    const numId = Number(id)
    const item = MOCK_MINUTES_DETAIL[numId] || MOCK_MINUTES_DETAIL[101] // 默认返回101防止空
    // 简单的深拷贝模拟
    return { data: JSON.parse(JSON.stringify(item)) } as any
  }
  return request.get<Minutes>(`/minutes/${id}`)
}

export async function getMinutesStatus(id: number | string) {
  if (USE_MOCK) {
    await delay(200)
    return { data: { status: 'completed' } } as any
  }
  return request.get<MinutesStatusResponse>(`/minutes/${id}/status`)
}

export async function uploadAudio(file: File) {
  if (USE_MOCK) {
    await delay(2000) // 模拟上传和转写启动
    return { data: { minutes_id: 104, status: 'transcribing' } } as any
  }
  const form = new FormData()
  form.append('audio_file', file)
  return request.post<{ minutes_id: number; status: string }>('/minutes', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 300000,
  })
}

export async function updateMinutesContent(id: number | string, minutes_content: string) {
  if (USE_MOCK) {
    await delay(500)
    console.log('Mock save content:', minutes_content)
    return { data: { success: true } } as any
  }
  return request.put<{ success: boolean }>(`/minutes/${id}`, {
    minutes_content,
  })
}

export async function classifyMinutes(
  id: number | string,
  data: { level: string; confirmed: boolean }
) {
  if (USE_MOCK) {
    await delay(500)
    console.log('Mock classify:', data)
    return { data: { success: true } } as any
  }
  return request.put<{ success: boolean }>(`/minutes/${id}/classify`, data)
}

export async function regenerateMinutes(id: number | string, prompt?: string) {
  if (USE_MOCK) {
    await delay(3000) // 模拟大模型生成耗时
    return { 
      data: { 
        minutes_content: `<h2>重新生成的纪要 (Prompt: ${prompt || '无'})</h2><p>这是重新生成后的新内容...</p>`, 
        title: '重新生成的标题' 
      } 
    } as any
  }
  return request.post<{ minutes_content: string; title: string }>(
    `/minutes/${id}/regenerate`,
    { prompt }
  )
}

export function exportMinutes(id: number | string, type: 'minutes' | 'dialogue') {
  // Mock下直接返回一个空Blob
  if (USE_MOCK) {
    return Promise.resolve({ data: new Blob(['Mock Word File'], { type: 'application/msword' }) }) as any
  }
  return request.get(`/minutes/${id}/export`, {
    params: { type },
    responseType: 'blob',
  })
}
