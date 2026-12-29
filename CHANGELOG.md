# Changelog

- **0.6.0**: Fixed external sharing across native Android (`ShareIntentPlugin`) and installed PWA (`POST /share-target` service worker) to save text, links, images, videos, and files into the Holding Area; defaulted streams to combined Daily view; redesigned Settings into a compact hairline-row sheet with toggle switches for all optional preferences.
- **0.5.1**: Switched directly to the Notepads section after unlocking instead of remaining on the Holding Area screen (except when unlocking inside the Move sheet).
- **0.5.0**: Added native Android fingerprint unlock for locked and hidden notepads with auto-prompt and PIN fallback, and fixed button, toolbar, popover, and modal clipping across narrow and short viewports.
- **0.4.1**: Restored left sidebar navigation with icons and the notepads list on tablet and desktop viewports while keeping the unified top bar on mobile.
- **0.4.0**: Moved primary navigation to a unified top bar across mobile and desktop, replaced the dot settings button with a consistent Settings gear icon, and unified toolbars, cards, segmented controls, and metadata styling across views.
- **0.3.0**: Added expandable Markdown composer with formatting toolbar, full note editor modal with live Write/Preview, `highlight.js` code block highlighting with language badge, non-selectable line numbers, and one-tap Copy code button, plus bulk-link split protection for code snippets.
- **0.2.4**: Fixed Android system navigation bar and modal bottom clipping, switched dark mode surfaces from navy blue to neutral dark grey, tightened mobile header spacing, and added full system back button control with tab history and double-back-to-exit.
- **0.2.3**: Aligned native Android Google Sign-In with explicit `['email', 'profile']` scopes and surfaced the actual error code/message on `SocialLogin.login` and `signInWithCredential` failures.
- **0.2.2**: Skipped unnecessary AuthorizationClient call and redundant scopes on initial Android Google Sign-In, and clarified Credential Manager `USER_CANCELLED` diagnostics for SHA-1/OAuth mismatches.
- **0.2.1**: Fixed Android Google Sign-In scopes by implementing `ModifiedMainActivityForSocialLoginPlugin` and forwarding authorization activity results in `MainActivity.java`.
- **0.2.0**: Added notepad pinning, device-saved tile/list view, in-notepad Standard/Locked/Hidden privacy menu, removed Disguised mode (auto-migrating legacy disguised pads to Hidden), excluded Holding Area from the Notepads list, and added a PIN-gated toggle to reveal private/hidden media in the Gallery.
- **0.1.0**: Added universal clickable link parsing (`http`/`https`/`www.`/bare domains), automatic splitting of bulk link pastes and existing multi-link notes, Split/Daily header view toggle, dead-link and duplicate-link flagging, and bulk cleanup deletion.
- **0.0.1**: Hid UI text, tips, tooltips, and metadata copy referencing hidden, private, or disguised notepads.
