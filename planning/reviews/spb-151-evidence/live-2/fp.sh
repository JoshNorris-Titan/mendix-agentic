cd /c/Users/Josh/Mendix/tt-proof
echo "main HEAD $(git -C main rev-parse HEAD)"; git -C main status --porcelain
(cd main && find "Titan Timee.mpr" mprcontents -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum)
echo "ui HEAD $(git -C ui rev-parse HEAD)"; git -C ui status --porcelain --ignored; ls ui/out/ports
echo state:; (cd .claude/state && find . -type f -print0 | sort -z | xargs -0 sha256sum)
