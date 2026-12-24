---
name: izsuite-commit-push
description: Use whenever Amer says commit, upload, update, or push IZSuite, so the whole project is committed and pushed to his private GitHub repo correctly.
---

# IZSuite commit + push

- Amer's rule: commit = **whole project**, then upload to GitHub.
  Repo `alshwrbjyamer911/izedsuite`, branch `main`, private — only
  Amer flips visibility. Local branch `master`.
- Before commit: run build, `npx tsc --noEmit`, all
  `ZedSuite/tests/*.test.mjs`, Python unittests. Report failures fixed,
  not just found.
- Push route is the GitHub connector snapshot
  (`/opt/hatch/bin/github push-files`): UTF-8 text only, ≤2,000 files /
  16 MiB, no deletions/binary. Binary assets (35) stay local — GitHub
  copy does not build as-is; say so. Read the connector's
  `references/snapshot-push.md` before pushing.
- Manifest outside repo via `git ls-files --cached --others
  --exclude-standard -z`, excluding sync records and binary paths.
  Check remote head first; reconcile divergence, never force.
- After confirmed push: append SHA + exact paths to
  `~/workspace/IZSuite.muse-github-snapshot-sync.json` (adjacent to
  repo), read back remote head and one changed file.
