# Migration incomplete

The Eleventy preview passes the standalone runtime plan: clean npm install, static site build, regression command and home HTTP probe. Direct `npm test` reported one passing test. Browser checks confirmed search, responsive tables and all four Mermaid diagrams. A clean comparison against the live sitemap matched all 106 original unique paths, and the preview builds 99 articles.

A fresh local Ruby baseline was unavailable. The existing Pages workflow, Codespaces configuration and Docker Compose remain on Jekyll until the preview is approved. Docker and GitHub Pages cutover have not been run.

| Contract | Source value | Target value | Why required | Alternatives considered | Validation evidence | Approval status |
| --- | --- | --- | --- | --- | --- | --- |
| Public URLs | GitHub Pages under `/azurekorea/` | Same | Preserve inbound links | None | Compared 106 unique public sitemap paths | preserved |
| Content and analytics | Markdown, diagrams and production GA4 | Same sources and ID; conditional Mermaid loading | Preserve editorial and reporting behavior | Client-rendered Markdown | Regression command and browser checks passed | preserved |
| Build, local development and CI | Ruby/Jekyll produces `_site` | Node/Eleventy preview produces `_preview` | Remove Ruby and the Jekyll theme | Keep the legacy stack | New build and preview validated; CI and developer environment unchanged | unapproved |