# Wedding guides

Run npm ci in web/ with Node 22. Use npx vite for /blog/ and the development-only read-only /blog/editor/ queue. Markdown changes reload the page. Never put customer information in this directory. The dev server is for trusted local use only.

## Editorial workflow

Create a unique, lowercase, hyphenated .md file in posts/. Check open PRs for similar topics. Copy an existing JSON header and leave one blank line before the article.

- title, description, date (YYYY-MM-DD), category and status are required. Categories are Invitations, Family and Professionals. Category selects the main product destination. The RSVP guide links to Family Pass.
- Optional fields are author, reviewed (YYYY-MM-DD after or on publication) and lang (en-IN, hi or gu). Write translated posts using their own slugs. The site navigation remains English.
- draft stays outside public builds. scheduled appears in the first build on or after the stated calendar date in India. published is immediately included regardless of date. Set the actual release date before merge. Dates do not trigger a deployment. Merge and release manually.
- Separate blocks with blank lines. Use ## headings, plain paragraphs, consecutive - list items, - [ ] tasks, > copyable messages, pipe tables with a --- separator per column and [label](/blog/other-guide/) links. Product URLs must be in the routes list in content.mjs. No raw HTML or external links. Images use ![Specific alt text](agency.jpg) or designs.jpg. To add photos update the approved image list and verify dimensions and usage rights. Use [budget] only in wedding-budget.md.
- Verify arithmetic, factual sources, pricing and actual permissions against the product. Use fictional people. Include one relevant next step. A submitted PR is a request for editorial review, never authorisation to deploy.

## Checks

npm run build and npm run build:hosted both execute generator tests and validate published links. After building, set CHROME_PATH to a Chrome executable and run node blog/browser.mjs. It runs a local Vite server and preview using stub analytics. Use go test ./cmd/shaadi-planner -run TestGuideCache for cache revalidation. Test product links on the Go site. Submit /sitemap.xml in Search Console after deployment and check /blog/feed.xml.

## Measurement

Register guide_path and first_guide as event-scoped GA4 custom dimensions. The first guide persists for up to 24 hours in the same browser tab while analytics is enabled. No UTMs are added to internal links. Events include blog_view, blog_engaged (visible at the 30 second check), blog_scroll_75, blog_template_copy, blog_share, blog_cta_click, budget_calculated and blog_invitation_preview. blog_wedding_created is deferred until the next measured public page following a successful Family Pass creation flow. It can undercount when the visitor never returns to a public page. The existing purchase event retains its transaction deduplication. Compare GA4 with verified orders. A share link click does not establish delivery.

Revert the PR and redeploy to roll back. There is no database migration.
