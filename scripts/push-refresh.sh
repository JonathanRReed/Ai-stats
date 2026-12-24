#!/bin/sh
# Pushes the refresh's one commit to main. When main moved during the run, the commit is put on top of the new main and
# pushed again, three tries in all. If main changed one of the same files, it stops: two versions of saved data are never mixed.
# The working tree is left alone, since a refresh can leave other files changed.
set -eu
refresh=$(git rev-parse HEAD)
commit=$refresh
for try in 1 2 3; do
  if git push origin "$commit:main"; then exit 0; fi
  if [ "$try" = 3 ]; then break; fi
  git fetch origin main
  base=$(git merge-base "$refresh" FETCH_HEAD)
  # Unquoted on purpose: one argument per file, and none of the saved files has a space in its name.
  both=$(git diff --name-only "$base" FETCH_HEAD -- $(git diff --name-only "$base" "$refresh"))
  if [ -n "$both" ]; then
    echo "::error::main changed the same files during this refresh, so its results were not saved: $(echo "$both" | tr '\n' ' ')"
    exit 1
  fi
  tree=$(git merge-tree --write-tree FETCH_HEAD "$refresh")
  commit=$(git log -1 --format=%B "$refresh" | git commit-tree "$tree" -p FETCH_HEAD)
done
echo '::error::The refresh could not push its results to main after three tries.'
exit 1
