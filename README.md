# Code Translator

A static, browser-based Java/Kotlin source conversion workspace with a downloadable engine-pack manager and offline storage.

## Current supported engine

- Java ↔ Kotlin: starter, pattern-based source transformer.
- Engine packs are listed in `engines/manifest.json`.
- Open **Download languages** to install, update, or remove a pack on this browser.
- The selected engine pack is not downloaded automatically when the user presses Translate.
- Each pack is checked against its declared SHA-256 and exact byte size before it is stored.
- Installed pack bytes are stored in Cache Storage; installed-version metadata is stored in IndexedDB.
- The service worker caches the app shell so a previously visited site can reopen offline.
- Single-file import, folder import and ordinary ZIP import are supported.
- Multi-file conversion retains relative paths and copies non-source files into the output ZIP.
- Failed conversions retain the original file and report the failure rather than silently deleting it.

## Accuracy boundary

The bundled Java/Kotlin engine is a **starter, pattern-based source transformer**. It is not a full Java or Kotlin parser, compiler, IDE refactoring engine or semantic-preserving project migrator. It does not guarantee that translated code compiles or behaves identically. Review diagnostics and compile/test results with the official target-language toolchain.

Project mode preserves paths and non-source files. It does not rewrite build scripts, resolve dependencies, migrate frameworks or perform whole-project semantic analysis.

**The application does not currently support every programming language.** A language appears in the selectors only after a corresponding real engine pack is added and published. A universal, correct translation between arbitrary programming languages cannot be promised by a single generic string-replacement engine.

## Offline behaviour

1. Visit the site over HTTPS and let it finish loading once.
2. Open **Download languages** while online.
3. Download the desired engine pack.
4. The pack is integrity-checked and saved in this browser profile.
5. Reopen the site later; the cached app shell and installed pack can be used offline.

The first visit and each pack's first download need an internet connection. Browser storage can be cleared by browser settings or operating-system storage pressure. Persistent storage is requested on a best-effort basis. Avoid private/incognito browsing when persistent packs are needed.

## Add another language

See `CONTRIBUTING.md`. Each pack must be a self-contained JavaScript ES module with `metadata`, `detect(source)` and `translate({ source, from, to, filename })`. Add its language entries and pack metadata (version, exact byte size, SHA-256, file path and supported language IDs) to the manifest. Never register an untested or placeholder pack as supported.

## Local development and tests

Serve the repository root over HTTP, not `file://`. With Node.js 20 or newer:

    npm test

No translation server, API key or code-upload endpoint is included. Source code is processed in the browser.

## Hosting

Enable GitHub Pages for the `main` branch and repository root. The service worker and offline storage require HTTPS (localhost is suitable for local development).
