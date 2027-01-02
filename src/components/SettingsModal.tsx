import { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Download,
  FileJson,
  FileText,
  Fingerprint,
  HardDrive,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react';
import { getBiometricUnavailableHint, type BiometricStatus } from '../lib/biometrics';
import { formatBytes } from '../lib/constants';
import { clearDrivePreviewCache } from '../lib/drive';
import { clearImageCache, getImageCacheStats, type ImageCacheStats } from '../lib/imageCache';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { DriveConnectionState } from '../lib/firebase';
import type { AutoLockMinutes, NotepadsViewMode, ThemePreference, VaultSettings } from '../types/notey';

interface SettingsModalProps {
  open: boolean;
  userEmail: string;
  settings: VaultSettings;
  driveConnected: boolean;
  driveState?: DriveConnectionState;
  driveBusy: boolean;
  queuedCount: number;
  flushingQueue: boolean;
  isPrivateRevealed: boolean;
  biometricStatus: BiometricStatus;
  biometricEnabled: boolean;
  biometricToggleBusy: boolean;
  defaultDailyView: boolean;
  padsViewMode: NotepadsViewMode;
  autoSplitLinks: boolean;
  openHoldingOnShare: boolean;
  galleryIncludePrivate: boolean;
  onToggleBiometric: (enabled: boolean) => void;
  onChangeTheme: (theme: ThemePreference) => void;
  onChangeAutoLock: (minutes: AutoLockMinutes) => void;
  onToggleLockOnHide: (enabled: boolean) => void;
  onToggleDefaultDailyView: (enabled: boolean) => void;
  onTogglePadsViewMode: (mode: NotepadsViewMode) => void;
  onToggleAutoSplitLinks: (enabled: boolean) => void;
  onToggleOpenHoldingOnShare: (enabled: boolean) => void;
  onToggleGalleryIncludePrivate: (enabled: boolean) => void;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onFlushQueue: () => void;
  onSetupOrChangePin: () => void;
  onLockNow: () => void;
  exportBusyFormat?: 'json' | 'markdown' | null;
  onExportBackup: (format: 'json' | 'markdown') => void;
  onSignOut: () => void;
  onClose: () => void;
}

interface ToggleRowProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, disabled, icon, onChange }: ToggleRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-full min-h-[44px] py-2 flex items-center justify-between gap-3 text-left transition-opacity ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {icon && <span className="shrink-0 text-[#203151]/65 dark:text-[#F4F0E8]/65">{icon}</span>}
        <div className="min-w-0">
          <div className="text-[13.5px] font-medium leading-tight text-[#203151] dark:text-[#F4F0E8] truncate">
            {label}
          </div>
          {description && (
            <div className="mt-0.5 text-[11.5px] leading-snug text-[#203151]/55 dark:text-[#F4F0E8]/55">
              {description}
            </div>
          )}
        </div>
      </div>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-10 shrink-0 rounded-full p-0.5 transition-colors duration-150 ${
          checked
            ? 'bg-[#203151] dark:bg-[#FFCB15]'
            : 'bg-[#203151]/20 dark:bg-white/20'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-[#FFFDF9] dark:bg-[#121212] shadow-sm transition-transform duration-150 ease-out ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

export function SettingsModal({
  open,
  userEmail,
  settings,
  driveConnected,
  driveState = driveConnected ? 'connected' : 'disconnected',
  driveBusy,
  queuedCount,
  flushingQueue,
  isPrivateRevealed,
  biometricStatus,
  biometricEnabled,
  biometricToggleBusy,
  defaultDailyView,
  padsViewMode,
  autoSplitLinks,
  openHoldingOnShare,
  galleryIncludePrivate,
  onToggleBiometric,
  onChangeTheme,
  onChangeAutoLock,
  onToggleLockOnHide,
  onToggleDefaultDailyView,
  onTogglePadsViewMode,
  onToggleAutoSplitLinks,
  onToggleOpenHoldingOnShare,
  onToggleGalleryIncludePrivate,
  onConnectDrive,
  onDisconnectDrive,
  onFlushQueue,
  onSetupOrChangePin,
  onLockNow,
  exportBusyFormat = null,
  onExportBackup,
  onSignOut,
  onClose,
}: SettingsModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [cacheStats, setCacheStats] = useState<ImageCacheStats>({ count: 0, totalBytes: 0 });
  const [clearingCache, setClearingCache] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void getImageCacheStats().then((stats) => {
      if (active) setCacheStats(stats);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const handleClearImageCache = async () => {
    setClearingCache(true);
    try {
      await clearImageCache();
      clearDrivePreviewCache();
      setCacheStats({ count: 0, totalBytes: 0 });
    } finally {
      setClearingCache(false);
    }
  };

  if (!open) return null;

  const hasPin = Boolean(settings.pinHash && settings.pinSalt);
  const biometricDisabled =
    biometricToggleBusy || (!biometricEnabled && (!hasPin || !biometricStatus.isAvailable));
  const biometricHint = !hasPin
    ? 'Set a PIN first'
    : !biometricStatus.isAvailable
      ? getBiometricUnavailableHint(biometricStatus)
      : undefined;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Settings"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-[420px] max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 px-5 pt-3 sm:pt-4 pb-[max(1rem,env(safe-area-inset-bottom,0px))] shadow-xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-9 h-1 rounded-full bg-[#203151]/15 dark:bg-white/20 mx-auto mb-2 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#203151]/10 dark:border-white/10">
          <h2 className="text-base font-semibold tracking-tight">Settings</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-w-[40px] min-h-[40px] -mr-2 flex items-center justify-center rounded-xl text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:bg-[#EFE9DC] dark:hover:bg-white/10 shrink-0"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>

        <div className="divide-y divide-[#203151]/10 dark:divide-white/10">
          {/* Account & Drive */}
          <section className="py-2.5 space-y-1">
            <div className="min-h-[44px] flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1 text-[13px] font-medium truncate text-[#203151]/85 dark:text-[#F4F0E8]/85">
                {userEmail}
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="h-8 px-2.5 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:opacity-90"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                Sign out
              </button>
            </div>

            <div className="min-h-[44px] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {driveConnected ? (
                  <Cloud className="w-4 h-4 text-[#3A7D6B] shrink-0" />
                ) : driveState === 'reconnecting' ? (
                  <RefreshCw className="w-4 h-4 text-[#203151]/60 dark:text-[#FFCB15] shrink-0 animate-spin" />
                ) : (
                  <CloudOff className="w-4 h-4 text-[#203151]/50 dark:text-[#F4F0E8]/50 shrink-0" />
                )}
                <div className="min-w-0 flex items-center gap-1.5 text-[13px]">
                  <span className="font-medium truncate">
                    {driveConnected
                      ? 'Drive connected'
                      : driveState === 'reconnecting'
                        ? 'Reconnecting Drive…'
                        : 'Drive offline'}
                  </span>
                  {queuedCount > 0 && (
                    <span className="text-xs text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums whitespace-nowrap">
                      · {queuedCount} queued
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {queuedCount > 0 && driveConnected && (
                  <button
                    type="button"
                    disabled={flushingQueue}
                    onClick={onFlushQueue}
                    className="h-8 px-2.5 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${flushingQueue ? 'animate-spin' : ''}`} />
                    {flushingQueue ? 'Syncing' : 'Upload'}
                  </button>
                )}
                {driveConnected ? (
                  <button
                    type="button"
                    onClick={onDisconnectDrive}
                    className="h-8 px-2.5 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium whitespace-nowrap"
                  >
                    Disconnect
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={driveBusy || driveState === 'reconnecting'}
                    onClick={onConnectDrive}
                    className="h-8 px-3 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                  >
                    {driveBusy || driveState === 'reconnecting'
                      ? 'Connecting…'
                      : driveState === 'needs_reconnect'
                        ? 'Reconnect'
                        : 'Connect'}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Display & Behaviour */}
          <section className="py-2.5">
            <h3 className="pb-1 text-xs font-medium text-[#203151]/50 dark:text-[#F4F0E8]/50">
              Display & behaviour
            </h3>

            <div className="min-h-[44px] py-1 flex items-center justify-between gap-3">
              <span className="text-[13.5px] font-medium whitespace-nowrap">Theme</span>
              <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#121212] w-[186px] shrink-0">
                {(['light', 'dark', 'system'] as ThemePreference[]).map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    onClick={() => onChangeTheme(pref)}
                    className={`h-7 rounded-[6px] text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                      settings.themePreference === pref
                        ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                        : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                    }`}
                  >
                    {pref}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#203151]/6 dark:divide-white/6">
              <ToggleRow
                label="Combined daily view"
                checked={defaultDailyView}
                onChange={onToggleDefaultDailyView}
              />
              <ToggleRow
                label="Tile grid for notepads"
                checked={padsViewMode === 'tile'}
                onChange={(checked) => onTogglePadsViewMode(checked ? 'tile' : 'list')}
              />
              <ToggleRow
                label="Auto-split multi-link pastes"
                checked={autoSplitLinks}
                onChange={onToggleAutoSplitLinks}
              />
              <ToggleRow
                label="Open Holding Area on share"
                checked={openHoldingOnShare}
                onChange={onToggleOpenHoldingOnShare}
              />
              {isPrivateRevealed && (
                <ToggleRow
                  label="Include unlocked items in Media"
                  checked={galleryIncludePrivate}
                  onChange={onToggleGalleryIncludePrivate}
                />
              )}
            </div>
          </section>

          {/* Security & Lock */}
          <section className="py-2.5">
            <h3 className="pb-1 text-xs font-medium text-[#203151]/50 dark:text-[#F4F0E8]/50">
              Security
            </h3>

            <div className="min-h-[44px] py-1 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <Shield className="w-4 h-4 text-[#203151]/65 dark:text-[#FFCB15] shrink-0" />
                <span className="text-[13.5px] font-medium truncate">
                  {hasPin ? 'PIN active' : 'No PIN set'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={onSetupOrChangePin}
                  className="h-8 px-2.5 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium whitespace-nowrap"
                >
                  {hasPin ? 'Change' : 'Set PIN'}
                </button>
                {isPrivateRevealed && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="h-8 px-2.5 rounded-lg bg-[#203151] dark:bg-[#FFCB15] text-[#FFFDF9] dark:text-[#121212] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    Lock
                  </button>
                )}
              </div>
            </div>

            <div className="min-h-[44px] py-1 flex items-center justify-between gap-3">
              <span className="text-[13.5px] font-medium whitespace-nowrap">Auto-lock</span>
              <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[#EFE9DC] dark:bg-[#121212] w-[156px] shrink-0">
                {([1, 5, 15] as AutoLockMinutes[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onChangeAutoLock(m)}
                    className={`h-7 rounded-[6px] text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                      settings.autoLockMinutes === m
                        ? 'bg-[#FFFDF9] dark:bg-[#333333] text-[#203151] dark:text-[#F4F0E8] font-semibold shadow-sm'
                        : 'text-[#203151]/60 dark:text-[#F4F0E8]/60 hover:text-[#203151] dark:hover:text-[#F4F0E8]'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-[#203151]/6 dark:divide-white/6">
              <ToggleRow
                label="Lock when tab or app hides"
                checked={settings.lockOnHide}
                onChange={onToggleLockOnHide}
              />
              {biometricStatus.isNativeAndroid && (
                <ToggleRow
                  label="Unlock with fingerprint"
                  description={biometricHint}
                  icon={<Fingerprint className="w-4 h-4" />}
                  checked={biometricEnabled}
                  disabled={biometricDisabled}
                  onChange={onToggleBiometric}
                />
              )}
            </div>
          </section>

          {/* Local Image Cache */}
          <section className="py-2.5">
            <div className="min-h-[44px] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <HardDrive className="w-4 h-4 text-[#203151]/65 dark:text-[#F4F0E8]/65 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium leading-tight truncate">
                    Local image cache
                  </div>
                  <div className="mt-0.5 text-[11.5px] leading-snug text-[#203151]/55 dark:text-[#F4F0E8]/55 tabular-nums">
                    {cacheStats.count === 0
                      ? 'Empty'
                      : `${cacheStats.count} ${cacheStats.count === 1 ? 'image' : 'images'} · ${formatBytes(cacheStats.totalBytes)}`}
                  </div>
                </div>
              </div>
              <button
                type="button"
                disabled={cacheStats.count === 0 || clearingCache}
                onClick={() => void handleClearImageCache()}
                className="h-8 px-2.5 rounded-lg bg-[#EFE9DC] dark:bg-white/10 text-xs font-medium whitespace-nowrap shrink-0 disabled:opacity-40 hover:opacity-90"
              >
                {clearingCache ? 'Clearing…' : 'Clear'}
              </button>
            </div>
          </section>

          {/* Local Backup / Export */}
          <section className="py-2.5 space-y-2">
            <div>
              <h3 className="text-xs font-medium text-[#203151]/50 dark:text-[#F4F0E8]/50">
                Backup &amp; export
              </h3>
              <p className="mt-0.5 text-[11.5px] leading-snug text-[#203151]/55 dark:text-[#F4F0E8]/55">
                Download unlocked notes, pads, metadata, and Drive file references.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exportBusyFormat !== null}
                onClick={() => onExportBackup('json')}
                className="min-h-[40px] px-3 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <FileJson className="w-3.5 h-3.5 shrink-0" />
                <span>{exportBusyFormat === 'json' ? 'Exporting…' : 'Export JSON'}</span>
              </button>
              <button
                type="button"
                disabled={exportBusyFormat !== null}
                onClick={() => onExportBackup('markdown')}
                className="min-h-[40px] px-3 rounded-xl bg-[#EFE9DC] dark:bg-white/10 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span>{exportBusyFormat === 'markdown' ? 'Exporting…' : 'Export Markdown'}</span>
              </button>
            </div>
          </section>

          {/* Footer / Install */}
          <footer className="pt-2.5 flex flex-col gap-2">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="w-full min-h-[40px] rounded-xl border border-[#203151]/15 dark:border-white/15 flex items-center justify-center gap-2 text-xs font-semibold hover:bg-[#EFE9DC]/60 dark:hover:bg-white/5"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                Install Notey
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <p className="text-[11.5px] text-center text-[#203151]/60 dark:text-[#F4F0E8]/60">
                Safari: tap Share, then Add to Home Screen.
              </p>
            )}
            <div className="text-center text-[11px] text-[#203151]/45 dark:text-[#F4F0E8]/45 tabular-nums">
              Notey v{__APP_VERSION__}
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
