'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

interface User {
  id: string;
  email: string;
  role: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  setUser: (user: User) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      setUser: (user) => set({ user, isAuthenticated: true }),
      logout: () => {
        if (typeof window !== 'undefined') {
          localStorage.removeItem('ad_access_token');
          localStorage.removeItem('ad_refresh_token');
          localStorage.removeItem('ad_user');
        }
        set({ user: null, isAuthenticated: false });
      },
    }),
    { name: 'ad-auth' }
  )
);

interface AppState {
  theme: 'dark' | 'light';
  language: 'en' | 'ta';
  sidebarOpen: boolean;
  toggleTheme: () => void;
  setLanguage: (lang: 'en' | 'ta') => void;
  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      language: 'en',
      sidebarOpen: true,
      toggleTheme: () => {
        const next = get().theme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        set({ theme: next });
      },
      setLanguage: (language) => set({ language }),
      toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),
      setSidebarOpen: (open) => set({ sidebarOpen: open }),
    }),
    { name: 'ad-app' }
  )
);
