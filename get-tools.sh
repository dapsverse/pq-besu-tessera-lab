#!/usr/bin/env bash
# Download pinned tools into ~/tools (JDK 21, Besu 24.12.2, Tessera 24.4.2). No resume: resumed downloads corrupted archives on a flaky link.
set -euo pipefail
mkdir -p "$HOME/tools"; cd "$HOME/tools"
dl() { # url out
  [ -s "$2" ] && return 0
  curl -sL --retry 5 --retry-all-errors -o "$2" "$1"
}
[ -d jdk-21* ] 2>/dev/null || { dl "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13.1%2B2/OpenJDK21U-jdk_x64_linux_hotspot_21.0.13.1_2.tar.gz" jdk21.tgz; gzip -t jdk21.tgz; tar xzf jdk21.tgz; }
[ -d besu-24.12.2 ] || { dl "https://github.com/besu-eth/besu/releases/download/24.12.2/besu-24.12.2.tar.gz" besu24.tgz; gzip -t besu24.tgz; tar xzf besu24.tgz; }
[ -d tessera ] || { dl "https://repo1.maven.org/maven2/net/consensys/quorum/tessera/tessera-dist/24.4.2/tessera-dist-24.4.2.tar" tessera.tar; tar tf tessera.tar >/dev/null; mkdir -p tessera; tar xf tessera.tar -C tessera --strip-components=1; }
echo "tools ready in $HOME/tools"
