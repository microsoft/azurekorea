# Jekyll baseline

The root project builds Markdown with Ruby/Bundler and Jekyll. Liquid files in `_layouts`, `_includes` and the root generate the site. `jekyll-paginate-v2`, `jekyll-sitemap`, `jekyll-feed`, `jekyll-seo-tag` and kramdown cover list routes, metadata and Markdown. The production workflow publishes `_site`; Codespaces and Docker Compose run Jekyll. The shared theme also loads Bootstrap, jQuery, Lunr and Mermaid.

Source inputs: 99 dated Markdown files, three category feeds, tags, about, 404 and a site feed. The deployed sitemap contains 107 entries with 106 unique paths. One slug represents two source files and serves the newer article. Published URL casing and punctuation are significant.

Source-baseline-blocked for a fresh Ruby build: `bundle` is not available locally and the checked-in workspace's ignored `_site` is stale. The deployed site and sitemap served as the observable route baseline; they are not a fresh build of the working tree.

| Contract | Source value | Target value | Why required | Alternatives considered | Validation evidence | Approval status |
| --- | --- | --- | --- | --- | --- | --- |
| Hosting and public URLs | GitHub Pages under `/azurekorea/` | Same | Existing links | None | Compared deployed sitemap | preserved |
| Build and preview | Ruby/Jekyll; `_site` | Node 22+/Eleventy; `_preview` during review | Remove Ruby/legacy theme | Browser-only Markdown would change post URLs and metadata | Build, tests and local preview | unapproved |
| Posts and tracking | Markdown with tables, diagrams and production GA4 | Same sources and measurement ID | Preserve authoring and reporting | None | Regression tests and browser verification | preserved |