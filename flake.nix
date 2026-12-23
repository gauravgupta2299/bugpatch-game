{
  # nix run github:gauravgupta2299/bugpatch-game        (try it)
  # nix profile install github:gauravgupta2299/bugpatch-game
  description = "bugpatch: an endless garden flyer for your terminal that your coding agent grows";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
      forAll = f: nixpkgs.lib.genAttrs systems (s: f nixpkgs.legacyPackages.${s});
    in {
      packages = forAll (pkgs: {
        default = pkgs.stdenvNoCC.mkDerivation {
          pname = "bugpatch";
          version = (builtins.fromJSON (builtins.readFile ./package.json)).version;
          src = ./.;
          nativeBuildInputs = [ pkgs.makeWrapper ];
          dontBuild = true;
          installPhase = ''
            mkdir -p $out/lib/bugpatch $out/share/man/man1
            cp -r bin src package.json LICENSE NOTICE $out/lib/bugpatch/
            cp man/bugpatch.1 $out/share/man/man1/
            makeWrapper ${pkgs.nodejs}/bin/node $out/bin/bugpatch --add-flags $out/lib/bugpatch/bin/bugpatch.mjs
          '';
          meta = {
            description = "Endless garden flyer for your terminal that your coding agent grows";
            homepage = "https://github.com/gauravgupta2299/bugpatch-game";
            license = pkgs.lib.licenses.asl20;
            mainProgram = "bugpatch";
          };
        };
      });
      apps = forAll (pkgs: { default = { type = "app"; program = "${self.packages.${pkgs.system}.default}/bin/bugpatch"; }; });
    };
}
