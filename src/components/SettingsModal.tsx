import {
  Cloud,
  CloudOff,
  Download,
  Fingerprint,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react';
import { NOTEY_FIRESTORE_DB_ID, NOTEY_PROJECT_ID } from '../lib/firebase';
import { getBiometricUnavailableHint, type BiometricStatus } from '../lib/biometrics';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { AutoLockMinutes, ThemePreference, VaultSettings } from '../types/notey';

interface SettingsModalProps {
  open: boolean;
  userEmail: string;
  settings: VaultSettings;
  driveConnected: boolean;
  driveBusy: boolean;
  queuedCount: number;
  flushingQueue: boolean;
  isPrivateRevealed: boolean;
  biometricStatus: BiometricStatus;
  biometricEnabled: boolean;
  biometricToggleBusy: boolean;
  onToggleBiometric: (enabled: boolean) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeAutoLock: (minutes: AutoLockMinutes) => void;
  onToggleLockOnHide: (enabled: boolean) => void;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onFlushQueue: () => void;
  onSetupOrChangePin: () => void;
  onLockNow: () => void;
  onSignOut: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  userEmail,
  settings,
  driveConnected,
  driveBusy,
  queuedCount,
  flushingQueue,
  isPrivateRevealed,
  biometricStatus,
  biometricEnabled,
  biometricToggleBusy,
  onToggleBiometric,
  onChangeTheme,
  onChangeAutoLock,
  onToggleLockOnHide,
  onConnectDrive,
  onDisconnectDrive,
  onFlushQueue,
  onSetupOrChangePin,
  onLockNow,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  const hasPin = Boolean(settings.pinHash && settings.pinSalt);
  const biometricDisabled =
    biometricToggleBusy || (!biometricEnabled && (!hasPin || !biometricStatus.isAvailable));
  const biometricSubtitle = !hasPin
    ? 'Set a PIN first to enable this on this device.'
    : !biometricStatus.isAvailable
      ? getBiometricUnavailableHint(biometricStatus)
      : 'Use fingerprint to unlock with PIN fallback.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-5 sm:p-6 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-3 sm:hidden" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-6">
          {/* Google Drive */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold">Google Drive</h3>
            <div className="rounded-2xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/8 dark:border-white/8 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {driveConnected ? (
                    <Cloud className="w-4 h-4 text-[#3A7D6B] shrink-0" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-[#203151]/55 dark:text-[#F4F0E8]/55 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">
                      {driveConnected ? 'Connected' : 'Not connected'}
                    </div>
                    <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60">
                      Access token stays in memory only
                    </div>
                  </div>
                </div>
                {driveConnected ? (
                  <button
                    type="button"
                    onClick={onDisconnectDrive}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={driveBusy}
                    onClick={onConnectDrive}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    {driveBusy ? 'Connecting…' : 'Connect Drive'}
                  </button>
                )}
              </div>

              {queuedCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#203151]/10 dark:border-white/10">
                  <span className="text-xs text-[#203151]/75 dark:text-[#F4F0E8]/75 tabular-nums min-w-0">
                    {queuedCount} file{queuedCount === 1 ? '' : 's'} queued in local storage
                  </span>
                  <button
                    type="button"
                    disabled={!driveConnected || flushingQueue}
                    onClick={onFlushQueue}
                    className="min-h-[36px] px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-medium flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${flushingQueue ? 'animate-spin' : ''}`} />
                    {flushingQueue ? 'Uploading…' : 'Upload now'}
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Privacy & PIN */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Lock</h3>
            <div className="rounded-2xl bg-[#F7F3EB] dark:bg-[#121212] border border-[#203151]/8 dark:border-white/8 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <Shield className="w-4 h-4 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium">
                      {hasPin ? 'PIN active' : 'No PIN set'}
                    </div>
                    <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60">
                      Salted PBKDF2-SHA256 hash
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSetupOrChangePin}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {hasPin ? 'Change PIN' : 'Set PIN'}
                </button>
              </div>

              {biometricStatus.isNativeAndroid && (
                <label
                  className={`flex items-center justify-between gap-3 pt-3 border-t border-[#203151]/10 dark:border-white/10 ${
                    biometricDisabled ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <Fingerprint className="w-4 h-4 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium">Unlock with fingerprint</div>
                      <div className="text-xs text-[#203151]/60 dark:text-[#F4F0E8]/60">
                        {biometricSubtitle}
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    disabled={biometricDisabled}
                    checked={biometricEnabled}
                    onChange={(e) => onToggleBiometric(e.target.checked)}
                    className="w-5 h-5 shrink-0 accent-[#203151] dark:accent-[#FFCB15]"
                  />
                </label>
              )}

              <div>
                <div className="text-xs font-medium text-[#203151]/75 dark:text-[#F4F0E8]/75 mb-1.5">
                  Auto-lock timer
                </div>
                <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#1E1E1E]">
                  {([1, 5, 15] as AutoLockMinutes[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChangeAutoLock(m)}
                      className={`h-9 rounded-[10px] text-xs font-medium tabular-nums transition-colors ${
                        settings.autoLockMinutes === m
                          ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                          : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                      }`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-sm min-w-0">Lock when tab or app hides</span>
                <input
                  type="checkbox"
                  checked={settings.lockOnHide}
                  onChange={(e) => onToggleLockOnHide(e.target.checked)}
                  className="w-5 h-5 shrink-0 accent-[#203151] dark:accent-[#FFCB15]"
                />
              </label>

              {isPrivateRevealed && (
                <button
                  type="button"
                  onClick={onLockNow}
                  className="w-full min-h-[44px] rounded-xl bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  Lock now
                </button>
              )}
            </div>
          </section>

          {/* Appearance */}
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold">Appearance</h3>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-[#EFE9DC] dark:bg-[#121212]">
              {(['light', 'dark', 'system'] as ThemePreference[]).map((pref) => (
                <button
                  key={pref}
                  type="button"
                  onClick={() => onChangeTheme(pref)}
                  className={`h-9 rounded-[10px] text-xs font-medium capitalize transition-colors ${
                    settings.themePreference === pref
                      ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                      : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                  }`}
                >
                  {pref}
                </button>
              ))}
            </div>
          </section>

          {/* Install PWA */}
          {!isInstalled && (isInstallable || isIOS) && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Install app</h3>
              {isInstallable ? (
                <button
                  type="button"
                  onClick={() => void install()}
                  className="w-full min-h-[44px] rounded-xl border border-[#203151]/20 dark:border-white/20 flex items-center justify-center gap-2 text-sm font-medium hover:bg-[#EFE9DC]/60 dark:hover:bg-white/5"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  Install Notey
                </button>
              ) : (
                <p className="text-xs text-[#203151]/70 dark:text-[#F4F0E8]/70">
                  On iPhone/iPad Safari, tap Share and choose Add to Home Screen.
                </p>
              )}
            </section>
          )}

          {/* Account */}
          <section className="pt-4 border-t border-[#203151]/10 dark:border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium truncate">{userEmail}</div>
                <div className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 truncate">
                  {NOTEY_PROJECT_ID} · {NOTEY_FIRESTORE_DB_ID}
                </div>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[40px] px-3.5 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                Sign out
              </button>
            </div>
            <div className="pt-1 text-center text-xs text-[#203151]/45 dark:text-[#F4F0E8]/45 tabular-nums">
              Notey v{__APP_VERSION__}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
