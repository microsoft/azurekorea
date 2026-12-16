---
name: "Azure Korea Blog Design"
description: "Use when changing Azure Korea blog UI, CSS, layouts, typography, colors, navigation, search, or responsive design."
applyTo: "blog/**"
---

Read the [Azure Korea color and layout guide](../../docs/design/azure-korea-color-guide.md) before making UI changes. Treat its palette and surface assignments as the source of truth.

- Reuse the palette tokens in `blog/static/site.css`. Update the guide and token test together when intentionally changing the palette.
- Keep a clear editorial hierarchy and use tinted surfaces only where the guide calls for emphasis.
- Preserve accessible controls, Markdown tables, Mermaid diagrams, and stable search dialog dimensions. Check the affected view in a desktop and a narrow mobile viewport.
- Run `npm test` after UI changes; the suite checks the documented palette against the CSS tokens.