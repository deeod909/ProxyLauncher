#!/usr/bin/env bash
set -euo pipefail
version=$(node -p "require('./current/Desktop/resources/app/package.json').version")
root="$PWD/build/ProxyLauncher-$version"
mkdir -p "$root" build/deps
cp -a current/. "$root/"
cat support/support-*.part > build/deps/support.zip
echo "fe2df2879c7ea30f9a06154a3ac6b758e53e8d5db0a01cb518203e1fa32dff71  build/deps/support.zip" | sha256sum -c
unzip -qo build/deps/support.zip -d "$root"
download() { curl --fail --location --retry 3 --silent --show-error "$1" -o "$2"; }
download https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip build/deps/electron.zip
echo "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3  build/deps/electron.zip" | sha256sum -c
unzip -qo build/deps/electron.zip -d "$root/Desktop"
mv "$root/Desktop/electron.exe" "$root/Desktop/ProxyShell.exe"
rm -f "$root/Desktop/resources/default_app.asar"
download https://github.com/SagerNet/sing-box/releases/download/v1.14.11/sing-box-1.14.11-windows-amd64.zip build/deps/sing.zip
echo "8cccfc8e6c8f1fe5c52095f62140b86c0b507a94b94010db4281b7dec7c27405  build/deps/sing.zip" | sha256sum -c
unzip -qo build/deps/sing.zip -d build/deps/sing
mkdir -p "$root/Core/Xray"
for f in sing-box.exe libcronet.dll; do
  found=$(find build/deps/sing -type f -name "$f" | head -1)
  test -n "$found"
  cp "$found" "$root/Core/$f"
done
# Select only the upstream Xray binary that matches the original distribution.
for tag in v26.12.22 v26.11.9 v26.10.31 v26.10.21 v26.9.30 v26.9.9 v26.7.28 v26.7.11 v26.6.27 v26.6.22; do
  rm -rf build/deps/xray
  if ! download "https://github.com/XTLS/Xray-core/releases/download/$tag/Xray-windows-64.zip" build/deps/xray.zip; then continue; fi
  unzip -qo build/deps/xray.zip -d build/deps/xray
  found=$(find build/deps/xray -type f -iname xray.exe | head -1)
  test -n "$found" || continue
  if echo "ae822a90c80378365c4656b6606b3f226d36aa7cd4c1255c37fb8f031fcab3eb  $found" | sha256sum -c --status; then
    cp "$found" "$root/Core/Xray/xray.exe"
    echo "Xray verified: $tag"
    break
  fi
done
# No substitute components: byte-for-byte match of runtime with the tested build.
(cd "$root"; sha256sum -c "$OLDPWD/runtime.sha256")
mkdir -p dist
(cd build; zip -q -r "../dist/ProxyLauncher-$version-win-x64.zip" "ProxyLauncher-$version")
unzip -tq "dist/ProxyLauncher-$version-win-x64.zip"
(cd dist; sha256sum "ProxyLauncher-$version-win-x64.zip" > "ProxyLauncher-$version-win-x64.zip.sha256")
