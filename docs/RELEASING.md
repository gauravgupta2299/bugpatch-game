# Releasing

Versions follow [semver](https://semver.org): **patch** (0.1.1) for fixes, **minor** (0.2.0) for new features, **major** (1.0.0) for changes that break something people rely on (save format, hook commands, CLI flags).

**Is a release due?** The README's "commits since" badge counts what's merged but unreleased (0 right after a release); `npm run release` with no arguments lists the same and suggests a version.

1. `npm run release` suggests the next version from the commit messages since the last tag (`fix:` → patch, `feat:` → minor, `feat!:` or `BREAKING CHANGE:` → major).
2. On an up-to-date `main`, `npm run release -- minor` (or `patch`, `major`, or an exact `1.2.3`) bumps the version in `package.json`, the man page and every file under `packaging/`, moves the "Unreleased" notes in `CHANGELOG.md` under the new version, commits that on a `release/vX.Y.Z` branch, pushes it and opens its pull request (needs `gh`, logged in). It refuses if "Unreleased" is empty or `main` isn't the same as GitHub's.
3. When CI passes, merge the pull request, and the `release` workflow releases `vX.Y.Z`. (Merges that keep the version release nothing. To release a version by hand, push its tag: `git tag v0.2.0 && git push origin v0.2.0`.)
4. The `release` workflow then:
   - runs the tests and builds `bugpatch_<version>_all.deb` and the npm tarball;
   - only when all of that passed, stages the version on npm through trusted publishing: no token, and a provenance badge on npm saying which commit and workflow built it (a version already on npm is skipped). **Approve it** on https://www.npmjs.com/package/bugpatch with your 2FA; until then `npm i -g bugpatch` still installs the previous version;
   - tags the version and creates the GitHub release with both plus `SHA256SUMS`, and prints the checksum the package files below need;
   - rebuilds the apt repository on the `gh-pages` branch (signed when the `APT_GPG_PRIVATE_KEY` secret is set).
5. Update the package managers that live outside this repo, using the checksum from step 4:
   - **Homebrew:** automatic. Once a week (Mondays) the `homebrew` workflow sees the new npm version and opens a PR on `gauravgupta2299/homebrew-bugpatch` with the new `url` and `sha256`; merge it. Don't want to wait? Actions → homebrew → Run workflow. (Needs the `BUGPATCH_TAP_TOKEN` secret: a fine-grained token for the tap repository only, with Contents and Pull requests read/write. Without it, update `url` and `sha256` in the tap's `Formula/bugpatch.rb` by hand.) Check: `brew install --build-from-source gauravgupta2299/bugpatch/bugpatch && brew test bugpatch`.
   - **AUR:** set `sha256sums` in `packaging/aur/PKGBUILD`, run `makepkg --printsrcinfo > .SRCINFO`, and push both to `ssh://aur@aur.archlinux.org/bugpatch.git`.
   - **Nix:** nothing to do; `flake.nix` builds from the repo.

## Demo GIF and screenshots

`node scripts/screenshot.mjs` and `node scripts/demo.mjs` regenerate `docs/img/` from sample data (never your own logs).

## One-time setup

- **npm** (done for `bugpatch`): publish once by hand (`npm publish --access public`) to create the package. Then on npmjs.com → the package → Settings → Trusted Publisher → GitHub Actions: this repository, workflow `release.yml`, "Allow npm publish" left unticked, so CI can only stage a version and a maintainer approves it with 2FA; and under Publishing access, require 2FA and disallow tokens. No secret is needed. A failed release run can be re-run: nothing is tagged until every build passed.
- **Homebrew:** create a public repo named `homebrew-bugpatch` containing `Formula/bugpatch.rb`.
- **apt:** turn on GitHub Pages for the `gh-pages` branch. For a signed repository, make a GPG key just for this (`gpg --quick-gen-key "bugpatch apt" default default never`) and save `gpg --armor --export-secret-keys` as the `APT_GPG_PRIVATE_KEY` secret. Without the key the README's apt instructions need `[trusted=yes]` instead of `signed-by`.
- **AUR:** create an AUR account with your SSH key; the first push to `aur@aur.archlinux.org:bugpatch.git` creates the package.
- **GitHub:** turn on private vulnerability reporting (Settings → Security) so SECURITY.md's link works.
