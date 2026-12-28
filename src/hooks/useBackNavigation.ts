import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useRef } from 'react';

type BackHandler = () => boolean;

/**
 * Handles Android hardware back button (via @capacitor/app) and browser popstate
 * so open modals, sheets, lightboxes, and search views close in order before exiting.
 */
export function useBackNavigation(handler: BackHandler): void {
  const handlerRef = useRef<BackHandler>(handler);
  handlerRef.current = handler;

  useEffect(() => {
    let removeNativeListener: (() => void) | null = null;

    if (Capacitor.isNativePlatform()) {
      const subPromise = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
        const consumed = handlerRef.current();
        if (!consumed) {
          if (canGoBack) {
            window.history.back();
          } else {
            void CapacitorApp.minimizeApp();
          }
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

    const onPopState = () => {
      const consumed = handlerRef.current();
      if (consumed) {
        window.history.pushState({ notey: true }, '');
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (removeNativeListener) removeNativeListener();
    };
  }, []);
}
