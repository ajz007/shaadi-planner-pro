# Wedding guides

The public footer links to /blog/. The Vite build writes index.html in each guide directory for the existing Go file server. No database, login, extra service or runtime Markdown parser is involved. Use the production build preview below for guides, not the Vite development server.

## Publish one article

1. Copy a file in posts/ using a permanent, unique lowercase hyphenated filename ending in .md. Check existing posts and outstanding PRs for the same intent.
2. Edit the JSON header. Use a single paragraph for the JSON (no blank lines inside it). Supply title, description, category (Invitations, Family or Professionals), date (YYYY-MM-DD) and status (draft or published). The category chooses the product link. Drafts stay in Git and are omitted from the public build. Never commit private wedding details.
3. After one blank line, use plain paragraphs, ## headings, contiguous "- " list items or "> " quotations. Separate blocks by blank lines. HTML is escaped. Inline markup, images and arbitrary links are unsupported. Reserve [budget] for wedding-budget.md.
4. Check the example, calculations, sources and product claims. Use fictional details. Choose published in a review branch to preview the article. The date is descriptive only. A deployed build exposes every published post regardless of its date.
5. From web/ run the following commands with Node 22.

```sh
npm ci
node --test blog/generate.test.mjs
npm run build:hosted
npx vite preview
```

Open /blog/ in preview. Check the article on mobile, its product link against the Go site, /blog/feed.xml and /sitemap.xml. A standalone Vite preview doesn't implement the Go API. Review and merge via a PR. Revert that PR and redeploy to roll back. Avoid renaming published files without redirects.

## Launch and measurement

Submit https://shaadiplannerpro.com/sitemap.xml in Search Console after deployment. Verify canonical URLs and indexability on production. The guides use the existing site analytics preference and measurement ID. With tracking enabled, use page_view by guide path and blog_cta_click, budget_calculated and blog_share (share link clicks only). No entered amounts are added to events. Compare with actual product use and verified purchases. A guide click does not prove a sale.

For recurring editorial work, propose one original guide per draft PR. Skip duplicates and pause when a previous article awaits review. Keep merge and deployment manual. No recurring job is installed by this change.
