# Eleventy migration

1. Complete: prepare a parallel Eleventy build with a static site layout, retaining source Markdown and production URLs.
2. Complete: recreate post lists, pagination, category/tag navigation, article metadata, search, RSS, sitemap and 404. Preserve tables, Mermaid and workflow-code examples.
3. In review: verify the preview and obtain approval before changing deployment or local development defaults.
4. Pending: switch GitHub Pages and Codespaces/Compose to Node, retire the Jekyll inputs and theme, and validate from a clean environment.

| Contract | Source value | Target value | Why required | Alternatives considered | Validation evidence | Approval status |
| --- | --- | --- | --- | --- | --- | --- |
| URL and hosting | GitHub Pages base `/azurekorea` | Same | Preserve existing URLs | None | 106 unique sitemap paths matched | preserved |
| Build and preview | Ruby/Bundler, Jekyll and `_site` | Node 22+/Eleventy preview; production artifact unchanged until review | Remove Ruby and Mediumish | Browser-side rendering | Node build and preview exercised | unapproved |
| Authoring and analytics | Markdown, Mermaid, GA4 in production | Same; Mermaid loaded on demand | Keep post and analytics behavior | None | Markdown regression assertions and browser flows | preserved |