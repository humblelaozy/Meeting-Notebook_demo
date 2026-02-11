/** 路由路径 */
export const ROUTES = {
  LOGIN: '/login',
  HOME: '/',
  MINUTES_DETAIL: '/minutes/:id',
  MINUTES_DETAIL_BY_ID: (id: number | string) => `/minutes/${id}`,
  PROOFREAD: '/proofread',
} as const

/** 密级展示文案 */
export const CLASSIFICATION_LABELS: Record<string, string> = {
  unset: '请选择密级',
  secret_1: '商密一级',
  secret_2: '商密二级',
  secret_3: '商密三级',
  non_secret: '不涉密',
}

/** Token 存储 key */
export const TOKEN_KEY = 'smart_minutes_token'
