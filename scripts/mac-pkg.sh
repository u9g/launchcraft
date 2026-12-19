#!/bin/sh
# Builds dist/<name>-<version>-<arch>.pkg: an Installer wizard whose "Customize" step has an optional desktop icon.
# electron-builder's own pkg target can't add choices, so this wraps the .app it builds with pkgbuild/productbuild.
set -e
cd "$(dirname "$0")/.."
name=$(node -p 'require("./package.json").productName')
version=$(node -p 'require("./package.json").version')
id=$(node -p 'require("./package.json").build.appId')
arch=$(uname -m)

npx electron-vite build
npx electron-builder --mac dir
app=$(ls -d dist/mac*/"$name.app" | head -1)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# the app, installed to /Applications and never "relocated" to a copy found elsewhere on disk
mkdir "$work/root"
cp -R "$app" "$work/root/"
pkgbuild --analyze --root "$work/root" "$work/components.plist"
plutil -replace 0.BundleIsRelocatable -bool NO "$work/components.plist"
pkgbuild --root "$work/root" --component-plist "$work/components.plist" --install-location /Applications \
  --identifier "$id" --version "$version" "$work/app.pkg"

# the desktop icon: no files, just a script (run as root) that links the app onto the desktop of whoever is at the screen
mkdir "$work/scripts"
cat > "$work/scripts/postinstall" <<SCRIPT
#!/bin/sh
user=\$(stat -f%Su /dev/console)
home=\$(dscl . -read "/Users/\$user" NFSHomeDirectory | awk '{print \$2}')
ln -sfn "\${2%/}/Applications/$name.app" "\$home/Desktop/$name"
chown -h "\$user" "\$home/Desktop/$name"
SCRIPT
chmod +x "$work/scripts/postinstall"
pkgbuild --nopayload --scripts "$work/scripts" --identifier "$id.desktop-icon" --version "$version" "$work/desktop-icon.pkg"

cat > "$work/distribution.xml" <<XML
<?xml version="1.0" encoding="utf-8"?>
<installer-gui-script minSpecVersion="2">
  <title>$name</title>
  <options customize="always" require-scripts="false" hostArchitectures="$arch"/>
  <domains enable_localSystem="true"/>
  <choices-outline>
    <line choice="app"/>
    <line choice="desktop-icon"/>
  </choices-outline>
  <choice id="app" title="$name" description="The launcher, in Applications." enabled="false">
    <pkg-ref id="$id"/>
  </choice>
  <choice id="desktop-icon" title="Desktop icon" description="An icon on your desktop that opens $name.">
    <pkg-ref id="$id.desktop-icon"/>
  </choice>
  <pkg-ref id="$id">app.pkg</pkg-ref>
  <pkg-ref id="$id.desktop-icon">desktop-icon.pkg</pkg-ref>
</installer-gui-script>
XML
productbuild --distribution "$work/distribution.xml" --package-path "$work" "dist/$name-$version-$arch.pkg"
echo "dist/$name-$version-$arch.pkg"
