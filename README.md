# Unified Inbox

Gmail, Outlook, WhatsApp Web (x2) and Arattai Web in one window. Logins are saved.

## Run it from source
1. Install Node.js (LTS) from nodejs.org
2. In this folder: `npm install` then `npm start`
3. Log in once in each app (scan the QR code for WhatsApp and Arattai).

## Make a real app (no terminal needed to open it)
Before building, open `package.json` and replace `your-email@example.com` and `YOUR_USERNAME`.

| Build on | Command | Result in `dist/` |
|---|---|---|
| Linux | `npm run dist:linux` | `.AppImage` (double-click to run) and `.deb` (installs to the app menu) |
| Windows | `npm run dist:win` | `...-windows-setup.exe` (installer) and `...-windows-portable.exe` (no install) |

- Build the Windows files on Windows (or let GitHub do it, below). Building them on Linux needs `wine`.
- Linux AppImage: `chmod +x UnifiedInbox-*.AppImage` once, then double-click it.
  Linux .deb: `sudo apt install ./UnifiedInbox-*.deb`, then open "Unified Inbox" from the app menu.
- Windows may show a "Windows protected your PC" warning because the app is not code-signed.
  Click "More info" then "Run anyway". (Code signing costs money, so it is left out.)

### Build both automatically with GitHub
Push the project to GitHub. The file `.github/workflows/build.yml` builds the Windows and Linux apps for you.
Open the **Actions** tab and run "Build apps" to get both downloads, or push a tag such as `v1.0.0`
(`git tag v1.0.0 && git push --tags`) to publish them on the Releases page.

## Two modes (top-left buttons)
- **Single window**: one app fills the window. Click any app button to switch to it.
- **Dual window**: two apps side by side.
  - Click the **whole app button** to put it in the next panel (it alternates Left, Right, Left...;
    the top bar shows which one is next).
  - Or press **Left** / **Right** on an app button to choose the panel yourself.
  - Choosing an app that is already in the other panel swaps the two panels.

All apps keep running in the background, so hidden chats still receive messages and the
red unread badges keep updating. The app and mode you used are remembered for next time.

## Per-app controls (top bar)
- / + zoom, Fit = auto-zoom to the panel width, reload button. Swap button swaps the panels.

## Shortcuts
Ctrl+1 single window, Ctrl+2 dual window, Ctrl+G swap panels.

## Customize
Edit the `PANES` list at the top of `main.js` (URLs, add or remove apps, `minWidth` for auto-fit).
Use `https://outlook.office.com/mail/` for a work/school Microsoft account.
On the Microsoft login tick "Keep me signed in" / press Yes. Logins are kept for 30 days.
