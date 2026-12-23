# Releasing

1. Move the "Unreleased" notes in `CHANGELOG.md` under a new version heading, and bump `version` in `package.json` and the `.TH` line of `man/bugpatch.1` (tests check that they match).
2. Commit, then tag and push: `git tag v0.2.0 && git push origin v0.2.0`.
3. The `release` workflow then:
   - runs the tests;
   - publishes to npm (needs the `NPM_TOKEN` repository secret);
   - builds `bugpatch_<version>_all.deb`;
   - creates a GitHub release with the `.deb` and the npm tarball;
   - prints the tarball's sha256.
4. **Homebrew:** in the tap repo `gauravgupta2299/homebrew-bugpatch`, copy `packaging/homebrew/bugpatch.rb` to `Formula/bugpatch.rb` and set `url` and `sha256` from step 3. Check it with `brew install --build-from-source gauravgupta2299/bugpatch/bugpatch && brew test bugpatch`.

## One-time setup

- npm: create the `bugpatch` package by publishing once by hand (`npm publish --access public`), then add an automation token as `NPM_TOKEN`.
- Homebrew: create a public repo named `homebrew-bugpatch` containing `Formula/bugpatch.rb`.
- GitHub: turn on private vulnerability reporting (Settings → Security) so SECURITY.md's link works.
