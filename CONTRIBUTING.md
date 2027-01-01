# Adding a language engine

The app shell discovers supported languages and engine packs from engines/manifest.json. Keep the shell generic: do not add language-specific translation rules to app.js.

## Engine module contract

Each downloadable pack must be a self-contained JavaScript ES module. The current loader reads the file from the same origin, checks its declared byte size and SHA-256 digest, saves the bytes in Cache Storage, and records the installed version in IndexedDB. It then imports the cached module through a Blob URL.

A pack must export:
- metadata: an object with id, version, name and supported languages.
- detect(source): returns one supported language id or unknown.
- translate({ source, from, to, filename }): returns { code, diagnostics, from, to, engine, engineVersion }.

Diagnostics use severity values error, warning or info. If a fatal error means the engine cannot produce a trustworthy result, return an error diagnostic and an empty output. Do not label output as fully validated unless the official target compiler was actually run.

Example shape:

    export const metadata = {
      id: "python-rust",
      version: "1.0.0",
      name: "Python ↔ Rust Engine",
      languages: ["python", "rust"]
    };

    export function detect(source) {
      // Return "python", "rust" or "unknown".
    }

    export function translate({ source, from, to, filename = "" }) {
      return {
        code: source,
        diagnostics: [{
          code: "REVIEW_REQUIRED",
          message: "Explain the limitations of this result.",
          severity: "warning",
          line: null
        }],
        from,
        to,
        engine: metadata.id,
        engineVersion: metadata.version
      };
    }

    export default { metadata, detect, translate };

## Register a pack

1. Add language metadata under languages in engines/manifest.json.
2. Add the self-contained engine file under engines/.
3. Calculate the exact UTF-8 byte count and lowercase SHA-256 digest of that exact file.
4. Add an engine registry entry with a unique id, file path, version, size, digest and the supported language ids.
5. Add test cases for source detection, both translation directions, diagnostics and edge cases.
6. Commit the engine file, manifest and tests together so the registry never points to a missing or mismatched file.

The manifest paths are relative to the site root. Keep engine packs on the same origin so browsers do not need cross-origin permissions.

## Quality requirements

- Declare only syntax and features that are actually supported.
- Preserve comments, string literals, line endings and source paths where possible.
- Never run downloaded pack code before digest verification.
- Report uncertainty about nullability, generics, exceptions, inheritance, runtime APIs, dependencies and framework constructs.
- Do not infer successful compilation from text transformation; compiler validation must be a separate, real step.
- Keep packs offline-capable and self-contained. If a pack needs WebAssembly grammars or other assets, extend the pack manifest and loader to integrity-check and cache every required asset.
- Never add private API keys, user code uploads, tracking or telemetry without a separate security and privacy review.