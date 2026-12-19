#!/bin/sh
# Builds dist/<name>-<version>.run: a self-extracting installer for the AppImage that walks through
# install -> desktop icon? -> done, in dialogs when zenity is around and in the terminal otherwise.
set -e
cd "$(dirname "$0")/.."
name=$(node -p 'require("./package.json").productName')
version=$(node -p 'require("./package.json").version')
slug=$(node -p 'require("./package.json").name')

npx electron-vite build
npx electron-builder --linux
appimage=$(ls dist/*"$version"*.AppImage | head -1)

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$appimage" "$work/$name.AppImage"
cp build/icon.png "$work/icon.png"

out="dist/$name-$version.run"
cat > "$out" <<SCRIPT
#!/bin/sh
set -e
name="$name"
data="\${XDG_DATA_HOME:-\$HOME/.local/share}"
app="\$data/$slug"

gui() { [ -n "\$DISPLAY\$WAYLAND_DISPLAY" ] && command -v zenity >/dev/null; }
ask() {
  if gui; then zenity --question --title="\$name Setup" --text="\$1"
  else printf '%s [Y/n] ' "\$1"; read -r answer; case "\$answer" in [nN]*) return 1 ;; esac
  fi
}
tell() { if gui; then zenity --info --title="\$name Setup" --text="\$1"; else echo "\$1"; fi; }

ask "Install \$name?" || exit 0
mkdir -p "\$app" "\$data/applications"
tail -n +\$(awk '/^__PAYLOAD__\$/ { print NR + 1; exit }' "\$0") "\$0" | tar -x -C "\$app"
chmod +x "\$app/\$name.AppImage"
cat > "\$data/applications/$slug.desktop" <<ENTRY
[Desktop Entry]
Type=Application
Name=\$name
Exec="\$app/\$name.AppImage"
Icon=\$app/icon.png
Categories=Game;
ENTRY

if ask "Add an icon to the desktop?"; then
  desktop=\$(xdg-user-dir DESKTOP 2>/dev/null || echo "\$HOME/Desktop")
  mkdir -p "\$desktop"
  cp "\$data/applications/$slug.desktop" "\$desktop/"
  chmod +x "\$desktop/$slug.desktop"
  gio set "\$desktop/$slug.desktop" metadata::trusted true 2>/dev/null || true
fi

tell "\$name is installed. Open it from your apps menu."
exit 0
__PAYLOAD__
SCRIPT
COPYFILE_DISABLE=1 tar -c -C "$work" "$name.AppImage" icon.png >> "$out"
chmod +x "$out"
echo "$out"
