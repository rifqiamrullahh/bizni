# Bizni Desktop (Windows)

## Decision

Bizni Desktop will be a Windows desktop distribution of the existing Bizni application, not a second POS implementation. The web application remains the source of truth for UI, authorization, pricing, checkout, tenant isolation, and offline outbox behavior.

The desktop shell target is **Tauri 2**. The packaged application must run the existing Next.js server locally as a managed sidecar and load it in the Tauri webview. A static export is not an acceptable shortcut: Bizni uses App Router server functionality, Route Handlers, Supabase server clients, and server-only service-role operations.

## Runtime architecture

- Tauri 2 owns the native Windows window, installer, application lifecycle, and narrowly scoped native capabilities.
- A bundled, pinned Node.js runtime starts the Next.js standalone server on a loopback-only port.
- The webview loads only the local loopback origin. The server must bind to loopback, use a per-launch random/ephemeral port where practical, and shut down with the desktop app.
- Supabase remains the cloud backend. Public Supabase URL/anon key are app configuration; the service-role key must never be shipped to the desktop client or bundled sidecar.
- Dexie + the existing outbox remain responsible for offline catalogue/cache/sales. Desktop packaging must not create a second database or alter the existing IndexedDB database name.
- Existing local ESC/POS print bridge remains the first supported printer path. Native printer integration is a later, separately tested enhancement.

## Security requirements

1. Never embed `SUPABASE_SERVICE_ROLE_KEY`, manual billing secrets, or other server secrets in the installer.
2. Desktop must use the same server-side authorization and tenant checks as web. Never move checkout validation or privileged RPC calls into the webview.
3. Bind the local server to loopback only; reject non-local Host/Origin values and do not expose it to the LAN.
4. Restrict Tauri capabilities to the minimum required. Do not grant arbitrary shell, filesystem, or remote URL access to the webview.
5. Use a supported Node runtime and pin its version/checksum in the build pipeline.
6. Preserve queued offline sales across app restarts and upgrade installs.

## Packaging plan

1. Add Tauri 2 Rust shell and Windows build prerequisites.
2. Configure Next.js standalone output and verify that all required server assets are included.
3. Add a Windows Node sidecar and lifecycle supervisor; wait for a healthy local server before showing the main window.
4. Add installer/build workflow for Windows x64 and document signing as a release prerequisite.
5. Test login, tenant switching, POS checkout, offline queue/replay, receipt printing, app restart, and upgrade behavior on a clean Windows machine.

## Important limitation

A Windows installer is not complete merely because the Tauri shell compiles. It is releasable only after the bundled Next.js server starts without a separately installed Node.js, uses no privileged secrets on-device, and passes the end-to-end checks above.
