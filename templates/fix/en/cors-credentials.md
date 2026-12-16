In {{location}} CORS accepts requests from any site and at the same time allows cookies or credentials to be sent.

Do this:
1. Replace the open origin with an explicit list of allowed domains, read from an environment variable (e.g. `ALLOWED_ORIGINS=https://mysite.com,https://www.mysite.com`).
2. With `credentials: true` the origin must be checked against that list: never use `origin: true`, `'*'` or the value of `req.headers.origin` without checking it.
3. If the API does not use cookies or sessions, consider removing `credentials: true`.
4. Show me the final configuration and explain how to test it with a request from an origin that is not allowed.
