# Spike Teleprompter

A free teleprompter for iPhone, with mirroring for teleprompter glass and Bluetooth remote control. It is a web app: no App Store, no account, and it works offline.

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

[MIT](LICENSE). The bundled PDF.js files keep their own licence, below.

## Credits

PDF reading uses [PDF.js](https://mozilla.github.io/pdf.js/) by Mozilla, under the [Apache 2.0 licence](public/vendor/pdfjs-LICENSE.txt).

Not affiliated with Ulanzi.
