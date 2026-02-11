import { request } from './request'
import type {
  ProofreadListItem,
  ProofreadDetail,
} from '@/types'
import {
  MOCK_PROOFREAD_LIST,
  MOCK_PROOFREAD_DETAIL,
  delay,
} from './mock'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

/** 获取校对记录列表 */
export async function getProofreadList() {
  if (USE_MOCK) {
    await delay(400)
    return { data: MOCK_PROOFREAD_LIST } as any
  }
  return request.get<ProofreadListItem[]>('/proofread')
}

/** 获取校对详情 */
export async function getProofreadById(id: number | string) {
  if (USE_MOCK) {
    await delay(500)
    const numId = Number(id)
    const item = MOCK_PROOFREAD_DETAIL[numId] || MOCK_PROOFREAD_DETAIL[201]
    return { data: JSON.parse(JSON.stringify(item)) } as any
  }
  return request.get<ProofreadDetail>(`/proofread/${id}`)
}

/** 查询校对状态 */
export async function getProofreadStatus(id: number | string) {
  if (USE_MOCK) {
    await delay(300)
    return { data: { status: 'completed' } } as any
  }
  return request.get<{ status: string }>(`/proofread/${id}/status`)
}

/** 从已有纪要开始校对 */
export async function startProofreadFromMinutes(minutesId: number) {
  if (USE_MOCK) {
    await delay(1500)
    return { data: { proofread_id: 201, status: 'processing' } } as any
  }
  return request.post<{ proofread_id: number; status: string }>('/proofread/from-minutes', {
    minutes_id: minutesId,
  })
}

/** 上传文档开始校对 */
export async function startProofreadFromUpload(file: File) {
  if (USE_MOCK) {
    await delay(2000)
    return { data: { proofread_id: 202, status: 'processing' } } as any
  }
  const form = new FormData()
  form.append('doc_file', file)
  return request.post<{ proofread_id: number; status: string }>('/proofread/from-upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  })
}

/** 保存修正文本 */
export async function saveCorrectedText(id: number | string, correctedText: string) {
  if (USE_MOCK) {
    await delay(400)
    return { data: { success: true } } as any
  }
  return request.put<{ success: boolean }>(`/proofread/${id}`, {
    corrected_text: correctedText,
  })
}

/** 导出校对结果 */
export function exportProofread(id: number | string) {
  if (USE_MOCK) {
    return Promise.resolve({
      data: new Blob(['Mock Proofread Word File'], { type: 'application/msword' }),
    }) as any
  }
  return request.get(`/proofread/${id}/export`, {
    responseType: 'blob',
  })
}
