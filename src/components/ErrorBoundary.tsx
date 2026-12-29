import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) readable = parsed.error;
    } catch {
      // Plain error message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Notey ErrorBoundary:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-[100dvh] overflow-y-auto flex items-center justify-center p-4 sm:p-6 pt-safe pb-safe bg-[#F7F3EB] dark:bg-[#121212] text-[#203151] dark:text-[#F4F0E8]">
          <div className="w-full max-w-md my-auto rounded-2xl bg-[#FFFDF9] dark:bg-[#1E1E1E] border border-[#203151]/10 dark:border-white/10 p-6 shadow-sm">
            <h1 className="text-xl font-semibold">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#203151]/75 dark:text-[#F4F0E8]/75 break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#203151] text-[#FFFDF9] dark:bg-[#FFCB15] dark:text-[#121212] font-medium text-sm hover:opacity-95 transition-opacity"
            >
              Reload Notey
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
