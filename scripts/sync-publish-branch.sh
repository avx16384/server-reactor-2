#!/usr/bin/env bash
# sync-publish-branch.sh — sync master working-tree diff → publish branch
#
# Follows PRINCIPLES.md (Publish branch workflow):
#   1. Worktree + sync script only — the publish branch is maintained from a
#      separate git worktree and synced only by this script.
#   2. No master history — only the working-tree diff (files) is copied.
#      master commits are never merged or replayed onto publish.
#   3. No plan files — all *.md files are dropped except the publish README.md.
#   4. Author identity — commits are authored as avx16384 <avx16384@example.com>.
#   5. Self-contained deps — workspace:* → npmjs version rewrite for published
#      packages.
#
# Usage:
#   ./scripts/sync-publish-branch.sh [--push] [--remote <name>]
#
# Options:
#   --push          force-push the publish branch to the remote (default: publish)
#   --remote NAME   remote to push to (default: publish)

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

PUBLISH_BRANCH="publish"
SOURCE_BRANCH="master"
WORKTREE_DIR="$REPO_ROOT/.publish-worktree"
PUBLISH_REMOTE="publish"
AUTHOR_NAME="avx16384"
AUTHOR_EMAIL="avx16384@example.com"
DO_PUSH=0

while [ $# -gt 0 ]; do
  case "$1" in
    --push) DO_PUSH=1; shift ;;
    --remote) PUBLISH_REMOTE="$2"; shift 2 ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

# ── npmjs-published packages: name → version range ───────────────────────
declare -A NPMJS_VERSIONS=(
  ["core-ast-ts"]="^0.3.0"
  ["server-reactor"]="^0.16.0"
  ["server-reactor-stdlib"]="^0.9.0"
  ["server-reactor-channel-ws"]="^0.3.0"
)

echo "▶ Syncing $SOURCE_BRANCH working-tree diff → $PUBLISH_BRANCH"

# ── 1. Create publish branch as an orphan (no master history) ─────────────
if ! git show-ref --verify --quiet "refs/heads/$PUBLISH_BRANCH"; then
  echo "▶ Creating orphan $PUBLISH_BRANCH (no history)"
  git checkout --orphan "$PUBLISH_BRANCH"
  git rm -rf --cached . >/dev/null 2>&1 || true
  git commit --allow-empty -m "chore(publish): initialize publish branch" \
    --author="$AUTHOR_NAME <$AUTHOR_EMAIL>" >/dev/null
  git checkout "$SOURCE_BRANCH" >/dev/null
fi

# ── 2. Ensure a worktree for the publish branch ───────────────────────────
# Clean up a stale worktree dir if git no longer tracks it.
if [ -d "$WORKTREE_DIR" ] && ! git -C "$WORKTREE_DIR" rev-parse --git-dir >/dev/null 2>&1; then
  echo "▶ Removing stale worktree dir $WORKTREE_DIR"
  rm -rf "$WORKTREE_DIR"
fi
if ! git worktree list --porcelain | grep -q "worktree $WORKTREE_DIR$"; then
  echo "▶ Adding worktree $WORKTREE_DIR → $PUBLISH_BRANCH"
  git worktree add "$WORKTREE_DIR" "$PUBLISH_BRANCH" >/dev/null
fi

# ── 3. Copy the working-tree diff (files only, no history) ────────────────
echo "▶ Copying working-tree files to publish worktree"
# Use rsync to mirror master's working tree, excluding:
#   - .git internals and the worktree itself
#   - node_modules / dist / build artifacts
#   - all markdown plan files (except the publish branch keeps its own README)
rsync -a --delete \
  --exclude '/.git' \
  --exclude '/.publish-worktree/' \
  --exclude '.publish-worktree' \
  --exclude 'node_modules' \
  --exclude 'dist' \
  --exclude 'dist-pak' \
  --exclude 'target' \
  --exclude 'results' \
  --exclude 'flamegraphs' \
  --exclude '.turbo' \
  --exclude '.farm-cache' \
  --exclude '*.md' \
  "$REPO_ROOT/" "$WORKTREE_DIR/" || {
  # rsync exit 24 = files vanished during transfer (transient); still valid
  rc=$?
  if [ "$rc" -eq 24 ]; then
    echo "▶ rsync: some files vanished during transfer (exit 24) — continuing"
  else
    exit "$rc"
  fi
}

# ── 4. Rewrite workspace:* → npmjs versions in the worktree ───────────────
echo "▶ Rewriting workspace:* → npmjs versions"
changed_files=0
while IFS= read -r pkg_json; do
  [ -f "$pkg_json" ] || continue
  rewritten=0
  for pkg_name in "${!NPMJS_VERSIONS[@]}"; do
    version="${NPMJS_VERSIONS[$pkg_name]}"
    if grep -q "\"$pkg_name\": *\"workspace:[^\"]*\"" "$pkg_json"; then
      node -e "
        const fs = require('fs');
        const p = process.argv[1];
        const j = JSON.parse(fs.readFileSync(p, 'utf8'));
        for (const sect of ['dependencies','devDependencies','peerDependencies','optionalDependencies']) {
          if (j[sect] && j[sect]['$pkg_name'] && String(j[sect]['$pkg_name']).startsWith('workspace:')) {
            j[sect]['$pkg_name'] = '$version';
          }
        }
        fs.writeFileSync(p, JSON.stringify(j, null, 2) + '\n');
      " "$pkg_json"
      rewritten=1
      echo "  $pkg_json: $pkg_name → $version"
    fi
  done
  [ "$rewritten" -eq 1 ] && changed_files=$((changed_files + 1))
done < <(find "$WORKTREE_DIR" -name 'package.json' -not -path '*/node_modules/*' -not -path '*/dist/*')
echo "▶ Rewrote $changed_files package.json file(s)"

# ── 5. Remove the core-ast-ts symlink (already gitignored on master) ──────
if [ -L "$WORKTREE_DIR/core-ast-ts" ]; then
  rm -f "$WORKTREE_DIR/core-ast-ts"
  echo "▶ Removed core-ast-ts symlink"
fi

# ── 6. Commit the sync in the worktree as avx16384 ────────────────────────
cd "$WORKTREE_DIR"
# Drop any md files that rsync may have kept (worktree state) — principle #3
find . -name '*.md' -not -path './node_modules/*' -not -name 'README.md' -delete
if ! git diff --quiet; then
  git add -A
  git -c user.name="$AUTHOR_NAME" -c user.email="$AUTHOR_EMAIL" commit -q -m "chore(publish): sync working-tree diff from $SOURCE_BRANCH

Auto-generated by sync-publish-branch.sh.
- no master history (diff-only sync)
- plan/*.md files excluded
- workspace:* → npmjs versions rewritten"
  echo "▶ Committed publish-branch sync as $AUTHOR_NAME"
else
  echo "▶ No changes to commit"
fi

# ── 7. Optionally force-push ──────────────────────────────────────────────
cd "$REPO_ROOT"
if [ "$DO_PUSH" -eq 1 ]; then
  echo "▶ Pushing $PUBLISH_BRANCH to '$PUBLISH_REMOTE'"
  git -C "$WORKTREE_DIR" push -f "$PUBLISH_REMOTE" "$PUBLISH_BRANCH"
  echo "▶ Also updating '$PUBLISH_REMOTE' main"
  git -C "$WORKTREE_DIR" push -f "$PUBLISH_REMOTE" "$PUBLISH_BRANCH:main"
fi

echo "✓ Done — $PUBLISH_BRANCH is synced (worktree: $WORKTREE_DIR)"
