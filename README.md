# Code Translator

A growing browser-based workspace for translating code between programming languages, beginning with Java and Kotlin.

## Current status

This is the first UI prototype. It includes:
- Java/Kotlin source and target selection
- Basic source-language detection
- Experimental rule-based transformations for a small set of constructs
- Copy and download output
- Local file import for small text files

## Important limitations

The current converter is **not** a complete Java/Kotlin compiler or project migration engine. It does not yet guarantee correctness for complex syntax, generics, nullability, annotations, frameworks, build files, dependencies, or multi-file projects. Always review and compile generated code.

## Roadmap

1. Add parser-based translation and diagnostics.
2. Add project and ZIP import while preserving folder structure.
3. Add validation and compiler-backed checks.
4. Add optional downloadable offline engine packs.
5. Add an online engine through a secure server-side API (never expose API secrets in this repository).
6. Expand language support through modular adapters.

## Run locally

Open `index.html` in a modern browser. No build step is required for this prototype.

## License

No license has been selected yet.
