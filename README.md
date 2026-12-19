# Launchcraft

[![Create an instance, filter Minecraft versions, and follow a simulated launch](docs/demo/launcher.gif)](docs/demo/launcher.mp4)

[Watch the MP4](docs/demo/launcher.mp4) · Recorded in Electron with sample instances and simulated game output.

A MultiMC-style Minecraft launcher: Electron + React + [shadcn/ui](https://ui.shadcn.com), built on [minecraft-wrap](https://github.com/PrismarineJS/node-minecraft-wrap) (using the [`support-latest` fork](https://github.com/u9g/node-minecraft-wrap-1/tree/support-latest) for modern versions).

```
npm install
npm run dev     # hot reload
npm start       # build and run
npm run dist    # installers in dist/ (add --win, --mac or --linux)
```

On Windows, `Launchcraft Setup <version>.exe` installs the app and puts an icon on the desktop.

Instances live in the app's user data folder; versions, libraries and assets are shared between them. Login is Microsoft-only via [prismarine-auth](https://github.com/PrismarineJS/prismarine-auth) device code; tokens are cached in the user data folder.

## Recording the demo

With FFmpeg installed, run `npm run demo` after installing dependencies. The script builds the renderer and records a hidden Electron window into `out/demo/launcher.mp4` and `out/demo/launcher.gif`. It uses a temporary profile and a demo preload, so it needs no Microsoft login or Minecraft installation.

GitHub Actions records each source branch push and saves both files as the `launcher-demo` artifact. Pushes to `main` also commit refreshed recordings to `docs/demo/` when they change. The publishing job needs permission to write repository contents.
