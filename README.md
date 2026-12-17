# mc-launcher

A MultiMC-style Minecraft launcher: Electron + React + [shadcn/ui](https://ui.shadcn.com), built on [minecraft-wrap](https://github.com/PrismarineJS/node-minecraft-wrap) (using the [`support-latest` fork](https://github.com/u9g/node-minecraft-wrap-1/tree/support-latest) for modern versions).

```
npm install
npm run dev     # hot reload
npm start       # build and run
```

Instances live in the app's user data folder; versions, libraries and assets are shared between them. Login is Microsoft-only via [prismarine-auth](https://github.com/PrismarineJS/prismarine-auth) device code; tokens are cached in the user data folder.
