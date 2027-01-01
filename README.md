# Code Translator

A static, browser-based Java/Kotlin translation workspace with independently downloadable JavaScript engine packs and offline support.

## What is included

- Java and Kotlin source/target selection with simple source detection.
- A separate JavaScript engine pack that can be downloaded on demand.
- SHA-256 and exact-size checks before a pack is accepted.
- Pack bytes stored in Cache Storage; installed-version metadata stored in IndexedDB.
- Service worker caching for the app shell so a previously visited site can reopen offline.
- Single-file import, directory import and ordinary ZIP import.
- Multi-file conversion with relative paths retained; non-source files are copied to the output ZIP.
- Diagnostics, copy, source download and project ZIP download.
- A small Node.js test suite.

## Important accuracy boundary

The bundled Java/Kotlin engine is a **starter, pattern-based source transformer**. It is not a full Java or Kotlin parser, compiler, IDE refactoring engine or semantic-preserving project migrator. It supports a limited set of common declarations and output calls and reports several known risk areas. It does not guarantee that translated code compiles or behaves identically. Review diagnostics and compile/test the result with the official toolchain for the target language.

Project mode preserves file paths and copies non-source files. It does not rewrite build scripts, resolve dependencies, migrate frameworks or perform whole-project semantic analysis. A file that fails a conversion check is retained unchanged and reported.

## Offline behaviour

1. Open the site over HTTPS and allow it to finish loading once.
2. Choose a supported language pair and download its engine pack while online.
3. The pack is integrity-checked and stored in this browser profile.
4. On a later visit, the cached app shell and installed engine can be used offline.

The first site visit and first download of each engine need an internet connection. Browser storage can be cleared by the user, browser settings or operating-system storage pressure; in that case a pack may need to be downloaded again. Service workers require HTTPS (localhost is suitable for local development). Do not use a private/incognito session if you expect persistent storage.

## Add another language

See CONTRIBUTING.md. The UI reads its language and engine registry from engines/manifest.json and expects each engine to be a self-contained ES module with metadata, detect(source), and translate({ source, from, to, filename }).

## Local development and tests

Serve the repository root over HTTP, not file://. With Node.js 20 or newer:

    npm test

No server, API key or code-upload endpoint is included. Source code is processed in the browser. Only the engine-pack file is fetched from the same site.

## Hosting

Enable GitHub Pages for the main branch and repository root. The service worker and offline storage need the site to be served over HTTPS.

## License

No license has been selected yet.