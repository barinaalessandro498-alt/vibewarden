# VibeWarden for Claude Code

Finds security problems in apps built with AI and fixes them together with you, one problem at a time. It checks API keys and secrets in the code and in the git history, exposed `.env` files, Supabase tables without RLS, open Firebase rules, overly permissive CORS, dependencies with known vulnerabilities and APIs without a login check.

Your code never leaves your computer: the scan runs locally. The only network call goes to OSV.dev, with just package names and versions, and you can turn it off by asking for an offline scan.

## Installation

In Claude Code:

```
/plugin marketplace add barinaalessandro498-alt/vibewarden
/plugin install vibewarden@vibewarden
```

## Commands

- `/vibewarden:scan [folder]`: runs the scan and sums up the problems in plain words. It does not change any file.
- `/vibewarden:fix [number | rule ID]`: fixes one problem at a time. It first explains what will change and waits for your "yes"; it asks for a separate confirmation before deleting files, installing packages or creating migrations; then it scans again to check.

Claude answers in the language you write in.

## Requirements

Node.js 22 or later and git. The plugin uses the `vibewarden` command if it is installed, otherwise `npx github:barinaalessandro498-alt/vibewarden`.

The plugin uses your Claude Code and your tokens: VibeWarden has no servers and never sees your code.
