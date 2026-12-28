# Changelog

- **0.2.2**: Skipped unnecessary AuthorizationClient call and redundant scopes on initial Android Google Sign-In, and clarified Credential Manager `USER_CANCELLED` diagnostics for SHA-1/OAuth mismatches.
- **0.2.1**: Fixed Android Google Sign-In scopes by implementing `ModifiedMainActivityForSocialLoginPlugin` and forwarding authorization activity results in `MainActivity.java`.
- **0.2.0**: Added notepad pinning, device-saved tile/list view, in-notepad Standard/Locked/Hidden privacy menu, removed Disguised mode (auto-migrating legacy disguised pads to Hidden), excluded Holding Area from the Notepads list, and added a PIN-gated toggle to reveal private/hidden media in the Gallery.
- **0.1.0**: Added universal clickable link parsing (`http`/`https`/`www.`/bare domains), automatic splitting of bulk link pastes and existing multi-link notes, Split/Daily header view toggle, dead-link and duplicate-link flagging, and bulk cleanup deletion.
- **0.0.1**: Hid UI text, tips, tooltips, and metadata copy referencing hidden, private, or disguised notepads.
