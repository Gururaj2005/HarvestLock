export type OtpFlowPurpose = 'signup' | 'password_reset';

export interface OtpFlowState {
  purpose: OtpFlowPurpose;
  email: string;
  verificationId: string;
  cooldownUntilMs: number;
}

export interface ActionTokenFlowState {
  purpose: 'signup_password_setup' | 'password_reset';
  email: string;
  actionToken: string;
}

const OTP_FLOW_STORAGE_KEY = 'harvestlock:otp_flow';

// Kept strictly in memory so manually entering /create-password or /reset-password cannot bypass OTP verification.
let inMemoryActionFlow: ActionTokenFlowState | null = null;

export function saveOtpFlowState(state: OtpFlowState): void {
  try {
    window.sessionStorage.setItem(OTP_FLOW_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

export function loadOtpFlowState(): OtpFlowState | null {
  try {
    const raw = window.sessionStorage.getItem(OTP_FLOW_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OtpFlowState>;
    if (
      (parsed.purpose === 'signup' || parsed.purpose === 'password_reset') &&
      typeof parsed.email === 'string' &&
      typeof parsed.verificationId === 'string' &&
      typeof parsed.cooldownUntilMs === 'number'
    ) {
      return parsed as OtpFlowState;
    }
  } catch {
    // Ignore malformed JSON.
  }
  return null;
}

export function clearOtpFlowState(): void {
  try {
    window.sessionStorage.removeItem(OTP_FLOW_STORAGE_KEY);
  } catch {
    // Ignore.
  }
}

export function setInMemoryActionFlow(state: ActionTokenFlowState | null): void {
  inMemoryActionFlow = state;
}

export function getInMemoryActionFlow(): ActionTokenFlowState | null {
  return inMemoryActionFlow;
}
