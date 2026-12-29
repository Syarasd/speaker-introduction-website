# Putting the hotel on a website

There are two ways. Both are written for current Chrome, Edge, Firefox and Safari; so far they have been tested in Chromium only.

**One file.** Upload `index.html` (and `bench.html` for the test bench). It also works when you open it by double-click.

**The `site/` folder** (made by `node build.mjs`). The first page is small and appears at once with a loading bar; the program
beside it is loaded after it. Upload everything in the folder, including the files that end in `.gz` and `.br`: servers that
know how to send packed files use them, others ignore them.

## Two headers make it faster

With these two headers the browser lets several processor cores work on the same collapse. Without them it runs on one core:
the same building solver, with fewer loose pieces in Game mode and more waiting in Accurate mode.

    Cross-Origin-Opener-Policy: same-origin
    Cross-Origin-Embedder-Policy: require-corp

How to send them:

| Where | What to do |
| --- | --- |
| Netlify, Cloudflare Pages | nothing, `site/_headers` does it |
| Vercel | nothing, `site/vercel.json` does it |
| Apache | nothing if `.htaccess` is allowed and `mod_headers` is on, `site/.htaccess` does it |
| nginx | add to the `location` block: `add_header Cross-Origin-Opener-Policy same-origin always; add_header Cross-Origin-Embedder-Policy require-corp always;` and, for packed files, `gzip_static on;` |
| GitHub Pages | cannot send headers, so it runs on one core |

Notes

- The page has to come over `https://` (or from `localhost`).
- The headers count for the whole page. If you show the hotel inside another page in an `<iframe>`, that outer page needs both
  headers too, and the frame needs `allow="cross-origin-isolated"`. Pictures or scripts from other websites on the outer page
  may then be blocked, so it is easiest to give the hotel a page of its own.
- To check: open Performance, run the stress test, and look at the line "Physics speed". It says how many cores were used.
