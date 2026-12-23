# Releasing

Versions follow [semver](https://semver.org): **patch** (0.1.1) for fixes, **minor** (0.2.0) for new features, **major** (1.0.0) for changes that break something people rely on (save format, hook commands, CLI flags).

1. `npm run release` suggests the next version from the commit messages since the last tag (`fix:` → patch, `feat:` → minor, `feat!:` or `BREAKING CHANGE:` → major).
2. On an up-to-date `main`, `npm run release -- minor` (or `patch`, `major`, or an exact `1.2.3`) bumps the version in `package.json`, the man page and every file under `packaging/`, moves the "Unreleased" notes in `CHANGELOG.md` under the new version, commits that on a `release/vX.Y.Z` branch, pushes it and opens its pull request (needs `gh`, logged in). It refuses if "Unreleased" is empty or `main` isn't the same as GitHub's.
3. When CI passes, merge the pull request, and the `release` workflow releases `vX.Y.Z`. (Merges that keep the version release nothing. To release a version by hand, push its tag: `git tag v0.2.0 && git push origin v0.2.0`.)
4. The `release` workflow then:
   - runs the tests and builds `bugpatch_<version>_all.deb` and the npm tarball;
   - builds single executables on four runners: `bugpatch-linux-x64`, `bugpatch-linux-arm64`, `bugpatch-macos-x64` and `bugpatch-windows-x64.exe` (each is smoke-tested). Not `bugpatch-macos-arm64`: GitHub's Apple-silicon runners are too often unavailable, so it's built by hand (below);
   - only when all of that passed, stages the version on npm through trusted publishing: no token, and a provenance badge on npm saying which commit and workflow built it (a version already on npm is skipped). **Approve it** on https://www.npmjs.com/package/bugpatch with your 2FA; until then `npm i -g bugpatch` still installs the previous version;
   - tags the version and creates the GitHub release with all of them plus `SHA256SUMS`, and prints the checksums the package files below need;
   - rebuilds the apt repository on the `gh-pages` branch (signed when the `APT_GPG_PRIVATE_KEY` secret is set).
5. On an Apple-silicon Mac, build `bugpatch-macos-arm64` from the release's tag and attach it:
   ```sh
   git switch --detach vX.Y.Z
   V=v22.24.0 T=$(mktemp -d)   # any official Node 22+; Homebrew's node can't build one
   curl -fsSL https://nodejs.org/dist/$V/node-$V-darwin-arm64.tar.gz | tar xz -C $T
   node scripts/build-sea.mjs --node $T/node-$V-darwin-arm64/bin/node
   BUGPATCH_HOME=$(mktemp -d) dist/bugpatch-macos-arm64 --version   # must print the version
   gh release download vX.Y.Z -p SHA256SUMS -D dist --clobber && (cd dist && shasum -a 256 bugpatch-macos-arm64 >> SHA256SUMS)
   gh release upload vX.Y.Z dist/bugpatch-macos-arm64 dist/SHA256SUMS --clobber
   ```
6. Update the package managers that live outside this repo, using the checksums from step 4:
   - **Homebrew:** copy `packaging/homebrew/bugpatch.rb` to `Formula/bugpatch.rb` in `gauravgupta2299/homebrew-bugpatch`, set `sha256` to the npm tarball's. Check: `brew install --build-from-source gauravgupta2299/bugpatch/bugpatch && brew test bugpatch`.
   - **Scoop:** set `hash` in `packaging/scoop/bugpatch.json` to the Windows exe's (later versions update themselves through `autoupdate`).
   - **winget:** set `InstallerSha256`, then open a PR adding `packaging/winget/*.yaml` under `manifests/g/gauravgupta2299/bugpatch/<version>/` in `microsoft/winget-pkgs` (`wingetcreate update` can do this).
   - **AUR:** set `sha256sums` in `packaging/aur/PKGBUILD`, run `makepkg --printsrcinfo > .SRCINFO`, and push both to `ssh://aur@aur.archlinux.org/bugpatch.git`.
   - **Nix:** nothing to do; `flake.nix` builds from the repo.

## Single executables by hand

`node scripts/build-sea.mjs` builds one for the machine you're on. It needs an official Node.js binary from nodejs.org (Homebrew and most distro builds lack the SEA fuse): `node scripts/build-sea.mjs --node /path/to/official/node`. On first run the executable extracts its files to `~/.cache/bugpatch/app/<version>-<hash>/` (Windows: `%LOCALAPPDATA%\bugpatch\app`). Set `BUGPATCH_SEA_CACHE` to put them elsewhere.

## Demo GIF and screenshots

`node scripts/screenshot.mjs` and `node scripts/demo.mjs` regenerate `docs/img/` from sample data (never your own logs).

## One-time setup

- **npm** (done for `bugpatch`): publish once by hand (`npm publish --access public`) to create the package. Then on npmjs.com → the package → Settings → Trusted Publisher → GitHub Actions: this repository, workflow `release.yml`, "Allow npm publish" left unticked, so CI can only stage a version and a maintainer approves it with 2FA; and under Publishing access, require 2FA and disallow tokens. No secret is needed. A failed release run can be re-run: nothing is tagged until every build passed.
- **Homebrew:** create a public repo named `homebrew-bugpatch` containing `Formula/bugpatch.rb`.
- **apt:** turn on GitHub Pages for the `gh-pages` branch. For a signed repository, make a GPG key just for this (`gpg --quick-gen-key "bugpatch apt" default default never`) and save `gpg --armor --export-secret-keys` as the `APT_GPG_PRIVATE_KEY` secret. Without the key the README's apt instructions need `[trusted=yes]` instead of `signed-by`.
- **AUR:** create an AUR account with your SSH key; the first push to `aur@aur.archlinux.org:bugpatch.git` creates the package.
- **GitHub:** turn on private vulnerability reporting (Settings → Security) so SECURITY.md's link works.
