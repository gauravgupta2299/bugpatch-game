# Homebrew formula for bugpatch.
# Lives in the tap repo github.com/gauravgupta2299/homebrew-bugpatch as Formula/bugpatch.rb,
# so users can run:  brew install gauravgupta2299/bugpatch/bugpatch
# After each npm release, update `url` and `sha256` (see docs/RELEASING.md).
class Bugpatch < Formula
  desc "Endless garden flyer for your terminal that your coding agent grows"
  homepage "https://github.com/gauravgupta2299/bugpatch-game"
  url "https://registry.npmjs.org/bugpatch/-/bugpatch-0.4.0.tgz"
  sha256 "REPLACE_WITH_SHA256_OF_THE_NPM_TARBALL"
  license "Apache-2.0"

  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
    man1.install_symlink libexec/"lib/node_modules/bugpatch/man/bugpatch.1"
  end

  test do
    assert_match "bugpatch #{version}", shell_output("#{bin}/bugpatch --version")
    assert_match "bugpatch", shell_output("#{bin}/bugpatch status --line")
  end
end
