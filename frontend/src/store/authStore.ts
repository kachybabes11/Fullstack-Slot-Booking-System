import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export interface AuthUser {
  id: number | string;
  email: string;
  isAdmin: boolean;
}

interface AuthSession {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
}

interface AuthState {
  accessToken: string | null;
  expiresAt: number | null;
  user: AuthUser | null;
  setSession: (session: AuthSession) => void;
  clearSession: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      expiresAt: null,
      user: null,
      setSession: ({ accessToken, expiresInSeconds, user }) =>
        set({
          accessToken,
          expiresAt: Date.now() + expiresInSeconds * 1000,
          user,
        }),
      clearSession: () =>
        set({
          accessToken: null,
          expiresAt: null,
          user: null,
        }),
    }),
    {
      name: "reelsbytuzzy-auth",
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ accessToken, expiresAt, user }) => ({
        accessToken,
        expiresAt,
        user,
      }),
    },
  ),
);
