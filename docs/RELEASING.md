# Releasing

1. Move the "Unreleased" notes in `CHANGELOG.md` under a new version heading. Bump the version in `package.json`, the `.TH` line of `man/bugpatch.1`, and every file under `packaging/` (`npm test` fails until they all match).
2. Commit, then tag and push: `git tag v0.2.0 && git push origin v0.2.0`.
3. The `release` workflow then:
   - runs the tests and builds `bugpatch_<version>_all.deb` and the npm tarball;
   - builds single executables on five runners: `bugpatch-linux-x64`, `bugpatch-linux-arm64`, `bugpatch-macos-arm64`, `bugpatch-macos-x64` and `bugpatch-windows-x64.exe` (each is smoke-tested);
   - only when all of that passed, publishes to npm (needs the `NPM_TOKEN` secret);
   - creates the GitHub release with all of them plus `SHA256SUMS`, and prints the checksums the package files below need;
   - rebuilds the apt repository on the `gh-pages` branch (signed when the `APT_GPG_PRIVATE_KEY` secret is set).
4. Update the package managers that live outside this repo, using the checksums from step 3:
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

- **npm:** publish once by hand (`npm publish --access public`) to create the package, then add an automation token as the `NPM_TOKEN` secret.
- **Homebrew:** create a public repo named `homebrew-bugpatch` containing `Formula/bugpatch.rb`.
- **apt:** turn on GitHub Pages for the `gh-pages` branch. For a signed repository, make a GPG key just for this (`gpg --quick-gen-key "bugpatch apt" default default never`) and save `gpg --armor --export-secret-keys` as the `APT_GPG_PRIVATE_KEY` secret. Without the key the README's apt instructions need `[trusted=yes]` instead of `signed-by`.
- **AUR:** create an AUR account with your SSH key; the first push to `aur@aur.archlinux.org:bugpatch.git` creates the package.
- **GitHub:** turn on private vulnerability reporting (Settings → Security) so SECURITY.md's link works.
