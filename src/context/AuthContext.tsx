import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  fetchCurrentSession,
  loginWithEmail,
  loginWithPhone,
  logoutSession,
} from '../services/authService';
import type {
  ApiResult,
  AuthUser,
  LoginCredentials,
  LoginSuccessData,
  PhoneLoginCredentials,
} from '../types/auth';

interface AuthContextValue {
  user: AuthUser | null;
  csrfToken: string | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  login: (credentials: LoginCredentials) => Promise<ApiResult<LoginSuccessData>>;
  loginWithPhoneNumber: (
    credentials: PhoneLoginCredentials,
  ) => Promise<ApiResult<LoginSuccessData>>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  useEffect(() => {
    let active = true;
    fetchCurrentSession()
      .then((session) => {
        if (active && session) {
          setUser(session.user);
          setCsrfToken(session.csrfToken);
        }
      })
      .finally(() => {
        if (active) {
          setIsBootstrapping(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function login(
    credentials: LoginCredentials,
  ): Promise<ApiResult<LoginSuccessData>> {
    const result = await loginWithEmail(credentials);
    if (result.ok && result.data) {
      setUser(result.data.user);
      setCsrfToken(result.data.csrfToken);
    }
    return result;
  }

  async function loginWithPhoneNumber(
    credentials: PhoneLoginCredentials,
  ): Promise<ApiResult<LoginSuccessData>> {
    const result = await loginWithPhone(credentials);
    if (result.ok && result.data) {
      setUser(result.data.user);
      setCsrfToken(result.data.csrfToken);
    }
    return result;
  }

  async function logout(): Promise<void> {
    await logoutSession(csrfToken);
    setUser(null);
    setCsrfToken(null);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        csrfToken,
        isAuthenticated: user !== null,
        isBootstrapping,
        login,
        loginWithPhoneNumber,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
