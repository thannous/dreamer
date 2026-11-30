# Site tool scripts

Archived site and SEO tools that no command, check or guide runs any more (archived on
2026-11-29). They are kept for provenance and possible future reference, but they are
not part of the normal build, check, deploy, or weekly SEO workflow. Their imports and
root paths were adjusted to this folder; run them from the repository root.

- `fix-blog-index-itemlist-source.js`: rewrote the ItemList JSON-LD of the blog index
  sources in `docs-src/content/blog/blog.index/`. It writes those files.
- `check-image-seo-browser.js`: checked the built `docs/` images in Playwright's Chromium.
- `import-generated-symbol-image.js`: imported a generated PNG as a symbol image under
  `docs-src/static/img/symbols/`.
- `browser-use-docs-server.mjs`: exports `startDocsBrowserServer`, which serves the built
  `docs/` (default `127.0.0.1:8020`) for a browser session; cited by a dated report in
  [the September J56 SEO campaign](https://github.com/thannous/dreamer/tree/c205c31895af07b7c54193fc426b0090d6ba2502/doc_web_interne/docs/seo-j56-2026-09-09).
