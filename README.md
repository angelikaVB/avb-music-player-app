# AVB Music Player - phone version

The same player as an installable web app for Android (and any modern
browser).  Nothing leaves the phone: songs you open are copied into the
app's own storage, analysed on the phone, and played by the browser's audio
engine.  Tempo and key changes run Rubber Band (GPL) compiled to
WebAssembly; MP3 copies use LAME (lamejs, LGPL; lame.sourceforge.net). Both are in `vendor/`
with their licences. FLAC copies use the app's own encoder (encode-worker.js).

## Install on Android

1. Open the app's https link in Chrome.
2. Menu (⋮) → **Add to Home screen** (or the **Install app** prompt) → Install.
3. It opens full screen from its own icon and works offline from then on.

## Opening songs from other apps

Android: in Files, Drive, WhatsApp, Downloads… tap **Share → AVB Player**; the song
opens and plays (Android does not list web apps under "Open with").  Windows/Mac
(installed from Chrome or Edge): right-click a song → **Open with → AVB Music Player**.

## What it does

Open files (several at once) → they join the queue.  Waveform with named
sections (a guess), tap to seek, A / B markers, loop, −10 / +10 s, speed
menu.  Music: tempo (½ / ×2), key with Camelot code, loudness (LUFS, range,
peak, RMS), bars/beats/sections.  Tempo & Key: 50–150 %, target BPM,
±12 semitones, keep the voice, faster or finer engine.  Save a copy: whole
song, A–B piece or the song with A–B cut out, as WAV 16/24/32-bit float, to
Downloads; never above the file's own depth; names say only what changed.
Notes per song, favourites, playlists, recent.  **Record** (Library page):
the microphone, or a USB audio interface the phone uses as its input, into
a 24-bit WAV that joins the queue; level meter, clip warning, running clock.
**Transcribe** (tool row under the song): the words sung or spoken, written
down on the phone or computer itself (Whisper large-v3-turbo through
transformers.js 4.3.2, `transcribe-worker.js`; the program comes from
jsDelivr and the 566 MB reader from Hugging Face, once, and are kept).  WebGPU where there is one, else the
processor on several cores (the phone's pages are cross-origin isolated for
that).  Timed lines, editable; Times, Copy, Save (.txt in Downloads), Send,
Use as lyrics (timed).  With a Start and End set (the scissors) or the A and B
marks, only that part is read, its lines put in among the others by time.

Not yet: FLAC/MP3 copies, Mix Compare, spectrogram.

## Develop

Static files, no build step.  Serve the folder over http (`python -m
http.server` inside it) and open it; the service worker caches the shell on
the first visit, so after changes bump `VERSION` in `sw.js`.
