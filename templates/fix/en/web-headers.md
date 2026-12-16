The site's responses ({{location}}) lack the security header `{{header}}`. Recommended starting value: `{{recommended}}`.

Do this:
1. Find where the project sets HTTP headers (e.g. `headers()` in `next.config`, `vercel.json`, `netlify.toml` or `_headers`, Express middleware like helmet, nginx configuration).
2. Add the header for every page. For the Content-Security-Policy start with `Content-Security-Policy-Report-Only` if the site uses external scripts or fonts, check the errors in the console and switch to the final version when there are none left.
3. Explain how to check it after the deploy (developer tools → Network → response headers).
