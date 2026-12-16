In {{location}} there is a secret key ({{secretType}}, preview {{masked}}) inside a .env file that git is tracking, or that is not excluded by `.gitignore`.

Do this:
1. If the file is already in the repository, remove it without deleting it from disk: `git rm --cached {{file}}`.
2. Add the lines `.env`, `.env.*` and `!.env.example` to `.gitignore` if they are missing, and check with `git check-ignore -v {{file}}` that the file is now ignored.
3. Create or update `.env.example` with the same variable names but empty values.

What I must do (not you): the key must be considered compromised because it stays in the git history. Explain how to rotate it: {{rotateWhere}}.
