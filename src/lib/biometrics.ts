import { Capacitor } from '@capacitor/core';
import {
  BiometricAuthError,
  BiometryType,
  NativeBiometric,
  type AvailableResult,
} from '@capgo/capacitor-native-biometric';
import { BIOMETRIC_ENABLED_STORAGE_KEY } from './constants';

export interface BiometricStatus {
  isNativeAndroid: boolean;
  isAvailable: boolean;
  biometryType: BiometryType;
  errorCode?: BiometricAuthError;
  label: string;
}

export interface BiometricVerifyResult {
  success: boolean;
  cancelled: boolean;
  errorMessage?: string;
}

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function getBiometryLabel(type: BiometryType): string {
  switch (type) {
    case BiometryType.FINGERPRINT:
    case BiometryType.TOUCH_ID:
      return 'Fingerprint';
    case BiometryType.FACE_AUTHENTICATION:
    case BiometryType.FACE_ID:
      return 'Face unlock';
    case BiometryType.IRIS_AUTHENTICATION:
      return 'Iris unlock';
    case BiometryType.MULTIPLE:
      return 'Biometrics';
    default:
      return 'Fingerprint';
  }
}

export function readBiometricEnabledPreference(): boolean {
  try {
    return window.localStorage.getItem(BIOMETRIC_ENABLED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeBiometricEnabledPreference(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(BIOMETRIC_ENABLED_STORAGE_KEY, '1');
    } else {
      window.localStorage.removeItem(BIOMETRIC_ENABLED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota or restricted webview errors
  }
}

function mapAvailableResult(result: AvailableResult): BiometricStatus {
  return {
    isNativeAndroid: true,
    isAvailable: result.isAvailable,
    biometryType: result.biometryType,
    errorCode: result.errorCode,
    label: getBiometryLabel(result.biometryType),
  };
}

export async function checkBiometricAvailability(): Promise<BiometricStatus> {
  if (!isAndroidNative()) {
    return {
      isNativeAndroid: false,
      isAvailable: false,
      biometryType: BiometryType.NONE,
      label: 'Fingerprint',
    };
  }
  try {
    const result = await NativeBiometric.isAvailable({ useFallback: false });
    return mapAvailableResult(result);
  } catch {
    return {
      isNativeAndroid: true,
      isAvailable: false,
      biometryType: BiometryType.NONE,
      errorCode: BiometricAuthError.BIOMETRICS_UNAVAILABLE,
      label: 'Fingerprint',
    };
  }
}

export function getBiometricUnavailableHint(status: BiometricStatus): string {
  switch (status.errorCode) {
    case BiometricAuthError.BIOMETRICS_NOT_ENROLLED:
      return 'Add a fingerprint in Android Settings to enable this.';
    case BiometricAuthError.PASSCODE_NOT_SET:
      return 'Set a screen lock in Android Settings first.';
    case BiometricAuthError.BIOMETRICS_UNAVAILABLE:
      return 'Biometric hardware is unavailable on this device.';
    default:
      return 'Biometric unlock is unavailable on this device.';
  }
}

export async function subscribeBiometricChanges(
  onChange: (status: BiometricStatus) => void
): Promise<() => void> {
  if (!isAndroidNative()) {
    return () => {};
  }
  try {
    const handle = await NativeBiometric.addListener('biometryChange', (result) => {
      onChange(mapAvailableResult(result));
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function verifyWithBiometrics(options?: {
  title?: string;
  subtitle?: string;
  description?: string;
  negativeButtonText?: string;
}): Promise<BiometricVerifyResult> {
  if (!isAndroidNative()) {
    return { success: false, cancelled: true };
  }

  try {
    await NativeBiometric.verifyIdentity({
      title: options?.title || 'Unlock Notey',
      subtitle: options?.subtitle || 'Confirm your identity',
      description: options?.description || 'Use your fingerprint to unlock.',
      negativeButtonText: options?.negativeButtonText || 'Use PIN',
      maxAttempts: 5,
    });
    return { success: true, cancelled: false };
  } catch (err: unknown) {
    const rawCode =
      err && typeof err === 'object' && 'code' in err
        ? Number((err as { code?: unknown }).code)
        : BiometricAuthError.UNKNOWN_ERROR;

    if (
      rawCode === BiometricAuthError.USER_CANCEL ||
      rawCode === BiometricAuthError.USER_FALLBACK ||
      rawCode === BiometricAuthError.SYSTEM_CANCEL ||
      rawCode === BiometricAuthError.APP_CANCEL
    ) {
      return { success: false, cancelled: true };
    }

    if (rawCode === BiometricAuthError.USER_TEMPORARY_LOCKOUT) {
      return {
        success: false,
        cancelled: false,
        errorMessage: 'Too many attempts. Try again shortly or enter your PIN.',
      };
    }

    if (rawCode === BiometricAuthError.USER_LOCKOUT) {
      return {
        success: false,
        cancelled: false,
        errorMessage: 'Biometrics locked. Enter your PIN to unlock.',
      };
    }

    if (rawCode === BiometricAuthError.BIOMETRICS_NOT_ENROLLED) {
      return {
        success: false,
        cancelled: false,
        errorMessage: 'No fingerprint enrolled on this device. Enter your PIN.',
      };
    }

    if (rawCode === BiometricAuthError.AUTHENTICATION_FAILED) {
      return {
        success: false,
        cancelled: false,
        errorMessage: 'Fingerprint not recognised. Try again or enter your PIN.',
      };
    }

    return {
      success: false,
      cancelled: false,
      errorMessage: 'Biometric check unavailable. Enter your PIN instead.',
    };
  }
}
