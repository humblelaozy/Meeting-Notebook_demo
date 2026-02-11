import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { User } from '@/types'
import { TOKEN_KEY } from '@/utils/constants'

interface AuthState {
  token: string | null
  user: User | null
  setAuth: (token: string, user: User) => void
  clearAuth: () => void
  isLoggedIn: () => boolean
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      token: null,
      user: null,
      setAuth: (token, user) => {
        localStorage.setItem(TOKEN_KEY, token)
        set({ token, user })
      },
      clearAuth: () => {
        localStorage.removeItem(TOKEN_KEY)
        set({ token: null, user: null })
      },
      isLoggedIn: () => !!get().token,
    }),
    {
      name: 'smart-minutes-auth',
      partialize: (s) => ({ token: s.token, user: s.user }),
    }
  )
)
