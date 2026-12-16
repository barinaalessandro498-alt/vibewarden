To verify: the API {{routeDesc}} in {{location}} does not seem to check who is calling it. This is a heuristic check and it could be a false alarm.

Do this:
1. Read the handler's code and, BEFORE changing anything, tell me whether the API is already protected (also through middleware, layouts, wrappers or checks in other files) and whether it should be public.
2. If it is public on purpose (public data, webhooks with signature verification…), explain it and change nothing.
3. If it is not protected and should be, add an authentication check using the system the project already uses (Supabase Auth, Auth.js/NextAuth, Clerk, JWT…) that answers 401 to unauthenticated users, and check that each user can act only on their own data.
