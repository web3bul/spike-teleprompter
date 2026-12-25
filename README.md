# BullCue

A free teleprompter for iPhone by [Web3Bull](https://web3bull.space), with mirroring for teleprompter glass and Bluetooth remote control. It is a web app: no App Store, no account, and it works offline.

**Use it:** https://spike-teleprompter.vercel.app

On iPhone, open the link in Safari, tap **Share**, then **Add to Home Screen**.

## Features

- Mirror left-right, upside down, or both
- Smooth scrolling set in words per minute, with a countdown
- Tap to pause, drag to find your place
- Script library with search, duplicate and undo
- Backup and restore through a single file
- Import PDF, Word (.docx) and text files
- Bluetooth remotes that act as a keyboard, game controller or iCade device, with buttons you can reassign
- Guided setup for the remote bundled with Ulanzi teleprompters (set its side switch to GAME)
- Scripts stay on your device; nothing is uploaded

## Good to know

- iPhones hide the on-screen keyboard while a Bluetooth remote is connected as a keyboard. Turn the remote off to type.
- Remote buttons that only change the volume cannot reach a web app.
- Scanned PDFs have no text to import.

## Development

Plain HTML, CSS and JavaScript with no build step. Serve the `public` folder:

```
python -m http.server 5180 --directory public
```

Run the tests with Node 20 or later:

```
npm test
```

Change `VERSION` in `public/sw.js` with every release, or installed copies keep the old files.

## Licence

[MIT](LICENSE). This covers the code only. The BullCue name, the Web3Bull name and the bull logo are not included, so please use your own name and icon if you publish a modified version.

The address, storage keys and backup files still use the first name, Spike, so that existing scripts and backups keep working.

## Credits

The interface font is [Archivo](https://github.com/Omnibus-Type/Archivo), under the [SIL Open Font Licence](public/fonts/OFL.txt).

PDF reading uses [PDF.js](https://mozilla.github.io/pdf.js/) by Mozilla, under the [Apache 2.0 licence](public/vendor/pdfjs-LICENSE.txt).

Not affiliated with Ulanzi.
