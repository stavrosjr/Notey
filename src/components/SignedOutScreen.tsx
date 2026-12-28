import { Lock, FolderOpen, Smartphone } from 'lucide-react';

interface SignedOutScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutScreen({ onSignIn, isSigningIn, notice }: SignedOutScreenProps) {
  return (
    <div className="min-h-screen w-full bg-[#F7F3EB] dark:bg-[#101828] text-[#203151] dark:text-[#F4F0E8] flex items-center justify-center p-6 pt-safe pb-safe">
      <div className="w-full max-w-lg">
        <div className="rounded-3xl bg-[#FFFDF9] dark:bg-[#172236] border border-[#203151]/10 dark:border-white/10 p-8 sm:p-10 shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-[#203151] flex items-center justify-center shrink-0">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect x="4" y="3" width="16" height="18" rx="3" stroke="#FFFDF9" strokeWidth="2" />
                <path d="M8 8h8M8 12h6" stroke="#FFFDF9" strokeWidth="2" strokeLinecap="round" />
                <circle cx="15.5" cy="16.5" r="2.5" fill="#FFCB15" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight leading-none">Notey</h1>
              <p className="mt-1 text-sm text-[#203151]/65 dark:text-[#F4F0E8]/65">
                Private notepads and media vault
              </p>
            </div>
          </div>

          <p className="mt-6 text-[15px] leading-relaxed text-[#203151]/85 dark:text-[#F4F0E8]/85">
            Capture notes, links, screenshots, PDFs, and files in a fast self-chat flow. Lightweight
            metadata syncs to your private Notey database, while full-resolution media stays in your
            own Google Drive.
          </p>

          <div className="mt-6 space-y-3 border-t border-[#203151]/10 dark:border-white/10 pt-5">
            <div className="flex items-start gap-3">
              <Smartphone className="w-4 h-4 mt-1 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
              <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                Holding Area inbox for incoming shares with one-tap filing into colour-coded notepads.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <Lock className="w-4 h-4 mt-1 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
              <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                Locked, Disguised, and Hidden modes protected by a salted PBKDF2 PIN and auto-lock.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <FolderOpen className="w-4 h-4 mt-1 text-[#203151]/70 dark:text-[#FFCB15] shrink-0" />
              <p className="text-sm text-[#203151]/80 dark:text-[#F4F0E8]/80">
                Sign-in only asks for your basic email and profile. Google Drive access is requested later
                only when you choose to connect it.
              </p>
            </div>
          </div>

          {notice && (
            <div className="mt-5 rounded-xl bg-[#9E473E]/10 dark:bg-[#9E473E]/25 border border-[#9E473E]/25 px-4 py-3 text-sm text-[#7A3028] dark:text-[#F7C7C2]">
              {notice}
            </div>
          )}

          <button
            type="button"
            onClick={onSignIn}
            disabled={isSigningIn}
            className="mt-7 w-full min-h-[48px] rounded-xl bg-[#FFFDF9] dark:bg-[#1E2C44] border border-[#203151]/20 dark:border-white/20 px-5 py-3 flex items-center justify-center gap-3 text-[15px] font-medium text-[#203151] dark:text-[#F4F0E8] hover:bg-[#EFE9DC]/60 dark:hover:bg-[#253652] transition-colors disabled:opacity-60 cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
              />
              <path
                fill="#4285F4"
                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
              />
              <path
                fill="#FBBC05"
                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
              />
              <path
                fill="#34A853"
                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
              />
            </svg>
            <span className="whitespace-nowrap">
              {isSigningIn ? 'Signing in…' : 'Sign in with Google'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
