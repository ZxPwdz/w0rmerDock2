# w0rmerDock 2

A dock for the Windows desktop. Every icon sits on the same plate under the same gloss, icons can live in folders, and
a look is a set of live settings instead of a Photoshop file.

It replaces w0rmerDock 1 (WPF), whose source was lost. That source was recovered from the program and is kept in
`v1-source` for reference.

## Running it

Start `dist\w0rmerDock2\w0rmerDock2.exe`. The folder can be moved or copied anywhere; icons, looks and settings are in
its `data` folder.

- If w0rmerDock 1 is running at the first start, its icons and skins are brought over. Later: Style Studio, *Dock*,
  *Bring over w0rmerDock 1*. Version 1 itself is only read, never changed.
- Needs Windows 10 or 11, the [.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) and the
  WebView2 Runtime, which Windows normally has.

| To… | do this |
|---|---|
| add something | drop an app, shortcut, file or folder on the bar |
| make a folder | hold one icon over another for a moment, or right-click the bar, *New folder* |
| take something off | drag it away from the bar (there is an Undo) |
| rename, change the icon, set a hotkey | right-click the icon |
| change the look, size, position, hover effect | right-click the bar, *Style Studio*, or double-click the tray icon |

## Making a look

**In Style Studio.** Pick a look and change anything; a built-in look is copied first. The dock changes as you go.
*Export* saves a look, pictures included, as one file to share.

**From a Photoshop skin.** *New look*, then *Skin picture*. The corners keep their shape at any width, so no more
"extended" versions. For your own icon plates choose *Icon plates*, *My own pictures*: one goes behind the icon, one
over it.

**By hand.** A look is a small file, `data\themes\<name>\theme.json`, that only lists what differs from Classic Red.
[theme.ts](src/Ui/src/theme/theme.ts) has every setting with its default. The looks that come with the dock are in
[themes](themes). For example:

```json
{ "name": "Toxic", "accent": "#39ff14", "material": "carbon", "glow": 24, "glowStrength": 0.5, "embers": 0.6 }
```

Restart the dock, or choose *Reload* in its tray menu, to see a file you edited by hand.

## Changing the program

Needs the .NET 10 SDK and Node.js 22 or newer.

```powershell
.\build.ps1
```

builds everything into `dist\w0rmerDock2`. A dock that is running from there is closed, updated and started again; its
`data` folder is not touched. `.\build.ps1 -Test` runs the tests first, which takes a little over a minute.

For work on the looks and the interface, use a normal browser, where every change shows up at once:

```powershell
npm --prefix src/Ui run dev
```

Then open <http://localhost:5199> for the dock, [/studio.html](http://localhost:5199/studio.html) for Style Studio, or
[/gallery.html](http://localhost:5199/gallery.html) for all looks under each other. It borrows the icons of the dock in
`dist` and changes nothing there.

| Folder | What is in it |
|---|---|
| `src\Host` | The program (C#, WinForms, WebView2): the see-through window, tray, hotkeys, icons, launching, import |
| `src\Ui` | The pages (React, TypeScript): `surface` draws the bar, `plate` the icon plates, `dock`, `folders`, `studio` |
| `themes` | The looks that come with the dock |
| `tests` | `Host.Tests` for the program, `Ui.E2E` for the pages in a real browser, `WindowGate` for the window itself |
| `v1-source` | What was recovered of version 1 |

To add a setting to looks: give it a default and a control in `theme.ts`, then use it in `surface\shader.ts`.

`tests\WindowGate` checks the window with real mouse clicks on the real desktop, so it takes over the mouse for about
ten seconds:

```powershell
dotnet run --project tests/WindowGate -c Release
```

`w0rmerDock2.exe --data <folder>` runs a second dock with its own settings, for trying things out.

## Good to know

- The dock lies on the desktop, behind other windows, and stays there during Win+D. It comes to the front while a
  folder or menu is open.
- Moving effects rest while the dock is covered, the PC is locked or the screen is off. They can be switched off
  altogether in Style Studio, *Dock*, *Moving effects*.
- Glass bends the wallpaper picture. It can't see desktop icons or an animated wallpaper behind the bar.
- When something goes wrong, `data\dock.log` says what.
