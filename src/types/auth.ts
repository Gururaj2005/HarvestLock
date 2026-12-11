/**
 * Supported HarvestLock stakeholder roles.
 * Role assignment and authorization are enforced exclusively server-side.
 */
export type UserRole =
  | 'farmer'
  | 'farm_supervisor'
  | 'fpo_representative'
  | 'agricultural_consultant'
  | 'buyer';

export type AuthChannel = 'email' | 'phone';

export interface AuthUser {
  id: string;
  email?: string;
  phoneNumber?: string;
  fullName: string;
  role: UserRole;
  organizationName?: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface PhoneLoginCredentials {
  phone: string;
  countryCode?: string;
  password: string;
  rememberMe: boolean;
}

export interface ApiResult<T = void> {
  ok: boolean;
  code: string;
  message: string;
  data?: T;
}

export interface OtpRequestData {
  verificationId: string;
  email: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export interface PhoneOtpRequestData {
  verificationId: string;
  phone: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
}

export interface OtpVerifyData {
  actionToken: string;
  email: string;
  expiresInSeconds: number;
}

export interface PhoneOtpVerifyData {
  actionToken: string;
  phone: string;
  expiresInSeconds: number;
}

export interface LoginSuccessData {
  user: AuthUser;
  csrfToken: string;
}

export const ROLE_DEFAULT_ROUTES: Record<UserRole, string> = {
  farmer: '/dashboard',
  farm_supervisor: '/dashboard',
  fpo_representative: '/dashboard',
  agricultural_consultant: '/dashboard',
  buyer: '/dashboard',
};
