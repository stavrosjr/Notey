import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef } from 'react';

type BackHandler = () => boolean;

const EXIT_CONFIRM_WINDOW_MS = 2000;

interface UseBackNavigationOptions {
  onExitPrompt?: () => void;
}

/**
 * Handles Android hardware/gesture back button (via @capacitor/app) and browser popstate
 * so open modals, menus, search bars, and navigation history unwind in order before
 * requiring a second press at the root view to minimize/exit.
 */
export function useBackNavigation(
  handler: BackHandler,
  options: UseBackNavigationOptions = {}
): void {
  const handlerRef = useRef<BackHandler>(handler);
  handlerRef.current = handler;

  const onExitPromptRef = useRef(options.onExitPrompt);
  onExitPromptRef.current = options.onExitPrompt;

  const lastBackAtRef = useRef<number>(0);

  useEffect(() => {
    let removeNativeListener: (() => void) | null = null;

    if (Capacitor.isNativePlatform()) {
      void CapacitorApp.toggleBackButtonHandler({ enabled: true }).catch(() => {
        // Safe fallback on older plugin builds.
      });

      const subPromise = CapacitorApp.addListener('backButton', () => {
        const consumed = handlerRef.current();
        if (consumed) {
          lastBackAtRef.current = 0;
          return;
        }

        const now = Date.now();
        if (now - lastBackAtRef.current < EXIT_CONFIRM_WINDOW_MS) {
          lastBackAtRef.current = 0;
          void CapacitorApp.minimizeApp();
        } else {
          lastBackAtRef.current = now;
          onExitPromptRef.current?.();
        }
      });

      subPromise
        .then((handle) => {
          removeNativeListener = () => {
            void handle.remove();
          };
        })
        .catch(() => {
          // Safe fallback if native bridge is absent.
        });
    }

    if (!Capacitor.isNativePlatform()) {
      const currentState = window.history.state as { noteyGuard?: boolean } | null;
      if (!currentState?.noteyGuard) {
        window.history.pushState({ noteyGuard: true }, '');
      }
    }

    const onPopState = () => {
      if (Capacitor.isNativePlatform()) return;
      const consumed = handlerRef.current();
      if (consumed) {
        lastBackAtRef.current = 0;
        window.history.pushState({ noteyGuard: true }, '');
        return;
      }

      const now = Date.now();
      if (now - lastBackAtRef.current >= EXIT_CONFIRM_WINDOW_MS) {
        lastBackAtRef.current = now;
        window.history.pushState({ noteyGuard: true }, '');
        onExitPromptRef.current?.();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (removeNativeListener) removeNativeListener();
    };
  }, []);
}
