/** 用户信息 */
export interface User {
  id: number
  username: string
}

/** 登录响应 */
export interface LoginResult {
  token: string
  user: User
}

/** 纪要状态 */
export type MinutesStatus =
  | 'processing'
  | 'transcribing'
  | 'generating'
  | 'completed'
  | 'failed'

/** 密级 */
export type ClassificationLevel =
  | 'unset'
  | 'secret_1'
  | 'secret_2'
  | 'secret_3'
  | 'non_secret'

/** 对话文本片段 */
export interface DialogueSegment {
  speaker: string
  speaker_name?: string
  start_time: number
  end_time: number
  text: string
}

/** 纪要记录 */
export interface Minutes {
  id: number
  user_id: number
  title: string
  audio_file_path: string
  dialogue_text: string | { segments: DialogueSegment[] }
  minutes_content: string
  classification_level: ClassificationLevel
  classification_confirmed: boolean
  duration: number
  status: MinutesStatus
  created_at: string
  updated_at: string
}

/** 纪要列表项（分页） */
export interface MinutesListItem {
  id: number
  title: string
  duration: number
  status: MinutesStatus
  classification_level: ClassificationLevel
  classification_confirmed: boolean
  created_at: string
}

/** 分页响应 */
export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  page_size: number
}

/** 纪要状态查询响应 */
export interface MinutesStatusResponse {
  status: MinutesStatus
  progress_msg?: string
}

// ============ V1.5 内容校对 ============

/** 校对状态 */
export type ProofreadStatus = 'pending' | 'processing' | 'completed' | 'failed'

/** 单段校对建议 */
export interface ProofreadSuggestion {
  type: string        // 表述 / 遣词造句 / 格式规范
  description: string
  suggestion: string
}

/** 单段校对结果 */
export interface ProofreadParagraph {
  paragraph_index: number
  original: string
  has_issues: boolean
  suggestions: ProofreadSuggestion[]
  corrected: string
}

/** 校对记录列表项 */
export interface ProofreadListItem {
  id: number
  title: string
  source_type: 'minutes' | 'upload'
  status: ProofreadStatus
  created_at: string
}

/** 校对详情 */
export interface ProofreadDetail {
  id: number
  user_id: number
  source_type: 'minutes' | 'upload'
  source_id?: number
  title: string
  original_text: string
  proofread_result: ProofreadParagraph[]
  corrected_text: string
  status: ProofreadStatus
  created_at: string
}
