// Everything a sound file says about itself (the user, 2026-11-28: "add Meta info to Info? all meta that audio
// contains"): the tags, the stream's own header, and every block the file holds, read from the file's bytes -
// nothing is guessed and nothing is fetched.  readMeta(blob, name) -> [{ title, rows: [[what, value], ...] }]

const lat = b => new TextDecoder("latin1").decode(b);
const utf = b => new TextDecoder("utf-8").decode(b);
const clean = s => String(s).replace(/\0+$/, "").replace(/\0/g, " / ").trim();
const cstr = b => { const z = b.indexOf(0); return lat(z < 0 ? b : b.subarray(0, z)).trim(); };   // a fixed-length field: up to its first zero
const cc = (u, o) => String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
const bytesText = n => n < 1024 ? `${n} bytes` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`;
const hex = (u, n = u.length) => Array.from(u.subarray(0, n), x => x.toString(16).padStart(2, "0")).join("");
const clock = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = (s % 60).toFixed(3).padStart(6, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
const grab = async (blob, off, len) => new Uint8Array(await blob.slice(Math.max(0, off), Math.max(0, off) + len).arrayBuffer());
const dvOf = u => new DataView(u.buffer, u.byteOffset, u.byteLength);
const printable = u => { for (let i = 0; i < Math.min(u.length, 64); i++) if (u[i] && (u[i] < 9 || (u[i] > 13 && u[i] < 32))) return false; return u.length > 0; };

// ---------------------------------------------------------------- ID3
const ID3 = {
  TIT1: "Grouping", TIT2: "Title", TIT3: "Subtitle", TPE1: "Artist", TPE2: "Album artist", TPE3: "Conductor", TPE4: "Remixed by", TALB: "Album", TCON: "Genre",
  TRCK: "Track", TPOS: "Disc", TYER: "Year", TDAT: "Date", TIME: "Time", TDRC: "Recording date", TDOR: "Original release", TDRL: "Release date", TORY: "Original year",
  TCOM: "Composer", TEXT: "Lyricist", TOLY: "Original lyricist", TOPE: "Original artist", TOAL: "Original album", TBPM: "BPM", TKEY: "Key", TLAN: "Language",
  TLEN: "Length (ms)", TSSE: "Encoder settings", TENC: "Encoded by", TDEN: "Encoding time", TDTG: "Tagging time", TCOP: "Copyright", TPRO: "Produced notice",
  TPUB: "Publisher", TSRC: "ISRC", TMED: "Media", TMOO: "Mood", TFLT: "File type", TOWN: "Owner", TRSN: "Station", TSOA: "Album sort", TSOP: "Artist sort",
  TSOT: "Title sort", TSO2: "Album artist sort", TSOC: "Composer sort", TCMP: "Compilation", TSST: "Set subtitle", TIPL: "Involved people", TMCL: "Musician credits",
  TDLY: "Playlist delay", TOFN: "Original file name", TSIZ: "Size", WCOM: "Commercial page", WCOP: "Copyright page", WOAF: "File's page", WOAR: "Artist's page",
  WOAS: "Source's page", WORS: "Station's page", WPAY: "Payment page", WPUB: "Publisher's page", PCNT: "Play count", MCDI: "CD identifier",
};
const V22 = { TT1: "TIT1", TT2: "TIT2", TT3: "TIT3", TP1: "TPE1", TP2: "TPE2", TP3: "TPE3", TAL: "TALB", TCO: "TCON", TRK: "TRCK", TPA: "TPOS", TYE: "TYER", TDA: "TDAT",
  TCM: "TCOM", TXT: "TEXT", TBP: "TBPM", TKE: "TKEY", TLA: "TLAN", TLE: "TLEN", TSS: "TSSE", TEN: "TENC", TCR: "TCOP", TPB: "TPUB", TRC: "TSRC", TXX: "TXXX",
  COM: "COMM", ULT: "USLT", PIC: "APIC", WXX: "WXXX", UFI: "UFID", CNT: "PCNT", POP: "POPM", GEO: "GEOB" };
const PIC = ["Other", "File icon", "Other file icon", "Front cover", "Back cover", "Leaflet", "Media", "Lead artist", "Artist", "Conductor", "Band", "Composer", "Lyricist",
  "Recording location", "During recording", "During performance", "Screen capture", "Bright fish", "Illustration", "Band logo", "Publisher logo"];
function decText(b, enc) {
  if (enc === 1 || enc === 2) {
    const be = enc === 2 || (b[0] === 0xFE && b[1] === 0xFF), skip = enc === 1 && ((b[0] === 0xFF && b[1] === 0xFE) || (b[0] === 0xFE && b[1] === 0xFF)) ? 2 : 0;
    return new TextDecoder(be ? "utf-16be" : "utf-16le").decode(b.subarray(skip));
  }
  return enc === 3 ? utf(b) : lat(b);
}
const endOf = (b, from, enc) => { const z = enc === 1 || enc === 2 ? 2 : 1; for (let i = from; i + z <= b.length; i += z) if (b[i] === 0 && (z === 1 || b[i + 1] === 0)) return [i, i + z]; return [b.length, b.length]; };
function id3v2(u) {
  const rows = [];
  if (u.length < 10 || cc(u, 0).slice(0, 3) !== "ID3") return null;
  const ver = u[3], flags = u[5], syn = o => ((u[o] & 127) << 21) | ((u[o + 1] & 127) << 14) | ((u[o + 2] & 127) << 7) | (u[o + 3] & 127), dv = dvOf(u);
  const size = syn(6), end = Math.min(u.length, 10 + size);
  rows.push(["Tag", `ID3v2.${ver}.${u[4]}, ${bytesText(size + 10)}${flags & 0x80 ? ", unsynchronised" : ""}${end < 10 + size ? " (only its first part was read)" : ""}`]);
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syn(10) : 4 + dv.getUint32(10);                    // an extended header
  const idLen = ver === 2 ? 3 : 4, headLen = ver === 2 ? 6 : 10;
  while (p + headLen <= end) {
    let fid = lat(u.subarray(p, p + idLen));
    if (!/^[A-Z0-9]+$/.test(fid)) break;
    const fs = ver === 2 ? (u[p + 3] << 16) | (u[p + 4] << 8) | u[p + 5] : ver === 4 ? syn(p + 4) : dv.getUint32(p + 4);
    const b = u.subarray(p + headLen, Math.min(end, p + headLen + fs));
    p += headLen + fs;
    if (!fs) continue;
    const raw = fid; if (ver === 2) fid = V22[fid] || fid;
    const what = n => `${n} (${raw})`, enc = b[0];
    try {
      if (fid === "TXXX" || fid === "WXXX") { const [a, n] = endOf(b, 1, enc); rows.push([`${clean(decText(b.subarray(1, a), enc)) || "(no name)"} (${raw})`, clean(fid === "WXXX" ? lat(b.subarray(n)) : decText(b.subarray(n), enc))]); }
      else if (fid[0] === "T") rows.push([what(ID3[fid] || "Text"), clean(decText(b.subarray(1), enc))]);
      else if (fid[0] === "W") rows.push([what(ID3[fid] || "Link"), clean(lat(b))]);
      else if (fid === "COMM" || fid === "USLT") {
        const lang = clean(lat(b.subarray(1, 4))), [a, n] = endOf(b, 4, enc), desc = clean(decText(b.subarray(4, a), enc));
        rows.push([`${fid === "COMM" ? "Comment" : "Lyrics"}${desc ? " “" + desc + "”" : ""}${lang && lang !== "XXX" ? " [" + lang + "]" : ""} (${raw})`, clean(decText(b.subarray(n), enc))]);
      }
      else if (fid === "APIC") {
        let mime, k;
        if (ver === 2) { mime = lat(b.subarray(1, 4)); k = 4; } else { const [a, n] = endOf(b, 1, 0); mime = lat(b.subarray(1, a)); k = n; }
        const type = b[k], [a, n] = endOf(b, k + 1, enc), desc = clean(decText(b.subarray(k + 1, a), enc));
        rows.push([what("Picture"), `${PIC[type] || "Type " + type}, ${mime || "?"}, ${bytesText(b.length - n)}${desc ? ", “" + desc + "”" : ""}`]);
      }
      else if (fid === "PRIV") { const [a, n] = endOf(b, 0, 0); rows.push([what("Private data"), `${clean(lat(b.subarray(0, a)))}: ${bytesText(b.length - n)}`]); }
      else if (fid === "UFID") { const [a, n] = endOf(b, 0, 0), id = b.subarray(n); rows.push([what("File identifier"), `${clean(lat(b.subarray(0, a)))}: ${printable(id) ? clean(lat(id)) : hex(id, 32)}`]); }
      else if (fid === "GEOB") { const [a, n] = endOf(b, 1, 0), [a2, n2] = endOf(b, n, enc), [a3, n3] = endOf(b, n2, enc); rows.push([what("Attached file"), `${clean(decText(b.subarray(n, a2), enc)) || "(no name)"}, ${clean(lat(b.subarray(1, a))) || "?"}, ${bytesText(b.length - n3)}${a3 > n2 ? ", “" + clean(decText(b.subarray(n2, a3), enc)) + "”" : ""}`]); }
      else if (fid === "POPM") { const [a, n] = endOf(b, 0, 0); rows.push([what("Rating"), `${b[n]} of 255${a ? " by " + clean(lat(b.subarray(0, a))) : ""}${b.length > n + 1 ? `, played ${dvOf(b).getUint32(Math.max(n + 1, b.length - 4))} times` : ""}`]); }
      else if (fid === "PCNT") rows.push([what("Play count"), String(dvOf(b).getUint32(Math.max(0, b.length - 4)))]);
      else if (fid === "CHAP" || fid === "CTOC") { const [a] = endOf(b, 0, 0); rows.push([what(fid === "CHAP" ? "Chapter" : "Table of contents"), clean(lat(b.subarray(0, a)))]); }
      else rows.push([what(ID3[fid] || "Frame"), bytesText(b.length)]);
    } catch (_) { rows.push([what(ID3[fid] || "Frame"), `${bytesText(b.length)} (could not be read)`]); }
  }
  return { rows, length: 10 + size + (flags & 0x10 ? 10 : 0) };
}
const GENRES = "Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,AlternRock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native American,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock".split(",");
function id3v1(t) {
  if (t.length < 128 || lat(t.subarray(0, 3)) !== "TAG") return null;
  const f = (a, b) => cstr(t.subarray(a, b)), rows = [];
  for (const [k, v] of [["Title", f(3, 33)], ["Artist", f(33, 63)], ["Album", f(63, 93)], ["Year", f(93, 97)], ["Comment", t[125] === 0 && t[126] ? f(97, 125) : f(97, 127)]]) if (v) rows.push([k, v]);
  if (t[125] === 0 && t[126]) rows.push(["Track", String(t[126])]);
  if (t[127] !== 255) rows.push(["Genre", GENRES[t[127]] || `number ${t[127]}`]);
  return rows;
}
function apeTag(u, at) {                                    // an APEv2 footer at ``at``: its items sit before it
  const dv = dvOf(u), size = dv.getUint32(at + 12, true), count = dv.getUint32(at + 16, true), rows = [];
  let p = at + 32 - size;
  if (p < 0) return [["Tag", `APEv2, ${bytesText(size)} (only its end was read)`]];
  for (let i = 0; i < count && p + 8 < at; i++) {
    const len = dv.getUint32(p, true), fl = dv.getUint32(p + 4, true); let k = p + 8; while (k < at && u[k]) k++;
    const key = lat(u.subarray(p + 8, k)), val = u.subarray(k + 1, k + 1 + len);
    rows.push([key, (fl >> 1 & 3) === 1 ? bytesText(len) : clean(utf(val))]);
    p = k + 1 + len;
  }
  return rows;
}
// ---------------------------------------------------------------- MP3 / AAC stream
const MP3_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
const MP3_KBPS = { 31: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448], 32: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
  33: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], 21: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256], 22: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
function mpegStream(u, audioBytes) {
  for (let i = 0; i + 200 < u.length; i++) {
    if (u[i] !== 0xFF || (u[i + 1] & 0xE0) !== 0xE0) continue;
    const ver = (u[i + 1] >> 3) & 3, layer = 4 - ((u[i + 1] >> 1) & 3), bi = u[i + 2] >> 4, ri = (u[i + 2] >> 2) & 3, mode = u[i + 3] >> 6;
    if (ver === 1 || layer === 4 || bi === 15 || bi === 0 || ri === 3) continue;
    const kbps = (MP3_KBPS[(ver === 3 ? 30 : 20) + (ver === 3 ? layer : Math.min(layer, 2))] || [])[bi], rate = MP3_RATES[ver][ri];
    if (!kbps) continue;
    const rows = [["Stream", `MPEG-${ver === 3 ? 1 : ver === 2 ? 2 : 2.5} Layer ${layer}`], ["Sample rate", `${rate} Hz`], ["Channels", ["Stereo", "Joint stereo", "Dual mono", "Mono"][mode]]];
    const side = ver === 3 ? (mode === 3 ? 17 : 32) : (mode === 3 ? 9 : 17), x = i + 4 + side, tag = lat(u.subarray(x, x + 4));
    const spf = layer === 1 ? 384 : layer === 3 && ver !== 3 ? 576 : 1152;
    if (tag === "Xing" || tag === "Info") {
      const dv = dvOf(u), fl = dv.getUint32(x + 4); let q = x + 8, frames = 0, bytes = 0;
      if (fl & 1) { frames = dv.getUint32(q); q += 4; } if (fl & 2) { bytes = dv.getUint32(q); q += 4; } if (fl & 4) q += 100;
      const quality = fl & 8 ? dv.getUint32(q) : null; if (fl & 8) q += 4;
      rows.push(["Bitrate", tag === "Info" ? `${kbps} kbps, constant` : frames && bytes ? `${Math.round(bytes * 8 / (frames * spf / rate) / 1000)} kbps average, variable` : "variable"]);
      if (frames) rows.push(["Frames", `${frames} (${clock(frames * spf / rate)})`]);
      if (quality !== null) rows.push(["Quality number", String(quality)]);
      const enc = clean(lat(u.subarray(q, q + 9)));
      if (/^[\x20-\x7e]{4,}$/.test(enc)) {
        rows.push(["Encoder", enc]);
        const lp = u[q + 12] * 100, delay = (u[q + 21] << 4) | (u[q + 22] >> 4), pad = ((u[q + 22] & 15) << 8) | u[q + 23];
        if (lp) rows.push(["Lowpass", `${lp} Hz`]);
        if (delay || pad) rows.push(["Encoder delay / padding", `${delay} / ${pad} samples`]);
      }
    } else if (lat(u.subarray(i + 36, i + 40)) === "VBRI") {
      const dv = dvOf(u), bytes = dv.getUint32(i + 46), frames = dv.getUint32(i + 50);
      rows.push(["Bitrate", frames ? `${Math.round(bytes * 8 / (frames * spf / rate) / 1000)} kbps average, variable (VBRI)` : "variable (VBRI)"]);
    } else {
      rows.push(["Bitrate", `${kbps} kbps (first frame; no encoder header)`]);
      if (audioBytes) rows.push(["Length at that bitrate", clock(audioBytes * 8 / (kbps * 1000))]);
    }
    return rows;
  }
  return null;
}
function adts(u) {
  if (u.length < 7 || u[0] !== 0xFF || (u[1] & 0xF6) !== 0xF0) return null;
  const rate = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350][(u[2] >> 2) & 15], ch = ((u[2] & 1) << 2) | (u[3] >> 6);
  return [["Stream", `AAC (ADTS), ${["Main", "LC", "SSR", "LTP"][u[2] >> 6]} profile`], ["Sample rate", rate ? `${rate} Hz` : "?"], ["Channels", String(ch)]];
}
// ---------------------------------------------------------------- WAV / AIFF
const INFO = { INAM: "Title", IART: "Artist", IPRD: "Album", ICRD: "Date", IGNR: "Genre", ICMT: "Comment", ISFT: "Software", ICOP: "Copyright", IENG: "Engineer", ITRK: "Track",
  IPRT: "Track", ISBJ: "Subject", IKEY: "Keywords", ITCH: "Technician", ISRC: "Source", IMED: "Medium", IARL: "Archive", ICMS: "Commissioned by", ILNG: "Language",
  IMUS: "Composer", IWRI: "Written by", ISRF: "Source form", TRCK: "Track", IAAR: "Album artist", ISTR: "Starring", IBPM: "BPM", ICNT: "Country" };
const WAVE_FMT = { 1: "PCM", 2: "Microsoft ADPCM", 3: "PCM float", 6: "A-law", 7: "µ-law", 17: "IMA ADPCM", 80: "MPEG", 85: "MP3", 255: "AAC", 0xFFFE: "Extensible" };
const NOTE = n => `${["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"][n % 12]}${Math.floor(n / 12) - 1} (${n})`;
function bext(u, rate) {
  const dv = dvOf(u), s = (a, n) => cstr(u.subarray(a, a + n)), rows = [];
  for (const [k, v] of [["Description", s(0, 256)], ["Originator", s(256, 32)], ["Originator reference", s(288, 32)], ["Origination date", s(320, 10)], ["Origination time", s(330, 8)]]) if (v) rows.push([k, v]);
  if (u.length >= 346) { const t = dv.getUint32(338, true) + dv.getUint32(342, true) * 4294967296; rows.push(["Time reference", rate ? `${t} samples (${clock(t / rate)})` : `${t} samples`]); }
  const ver = u.length >= 348 ? dv.getUint16(346, true) : 0;
  rows.push(["BWF version", String(ver)]);
  if (ver >= 1 && u.length >= 412 && u.subarray(348, 412).some(x => x)) rows.push(["UMID", hex(u.subarray(348, 412))]);
  if (ver >= 2 && u.length >= 422) {
    const f = (o, unit) => { const v = dv.getInt16(o, true); return v === 0x7FFF ? null : `${(v / 100).toFixed(2)} ${unit}`; };
    for (const [k, v] of [["Loudness", f(412, "LUFS")], ["Loudness range", f(414, "LU")], ["Max true peak", f(416, "dBTP")], ["Max momentary", f(418, "LUFS")], ["Max short-term", f(420, "LUFS")]]) if (v) rows.push([k, v]);
  }
  if (u.length > 602) { const h = clean(lat(u.subarray(602))); if (h) rows.push(["Coding history", h]); }
  return rows;
}
async function riff(blob, out, rf64) {
  const stream = [], tags = [], bwf = [], music = [], other = [];
  let p = 12, rate = 0, dataBytes = 0, blockAlign = 0, big = null;
  while (p + 8 <= blob.size) {
    const h = await grab(blob, p, 8), id = cc(h, 0); let size = dvOf(h).getUint32(4, true);
    if (!/^[\x20-\x7e]{4}$/.test(id)) { other.push(["Unreadable data", `${bytesText(blob.size - p)} from byte ${p}`]); break; }
    if (id === "data" && size === 0xFFFFFFFF && big) size = big;
    const body = async (max = 4 * 1048576) => grab(blob, p + 8, Math.min(size, max, Math.max(0, blob.size - p - 8)));
    if (id === "ds64") { const d = dvOf(await body()); big = d.getUint32(8, true) + d.getUint32(12, true) * 4294967296; }
    else if (id === "fmt ") {
      const u = await body(), d = dvOf(u); let tag = d.getUint16(0, true); const ch = d.getUint16(2, true), bits = d.getUint16(14, true);
      rate = d.getUint32(4, true); blockAlign = d.getUint16(12, true);
      let kind = WAVE_FMT[tag] || `format ${tag}`;
      if (tag === 0xFFFE && u.length >= 40) { const sub = d.getUint16(24, true); kind = `${WAVE_FMT[sub] || "format " + sub} (extensible)`; stream.push(["Valid bits", String(d.getUint16(18, true))], ["Speaker mask", "0x" + d.getUint32(20, true).toString(16)]); tag = sub; }
      stream.unshift(["Stream", kind], ["Sample rate", `${rate} Hz`], ["Channels", String(ch)], ["Bit depth", `${bits}-bit${tag === 3 ? " float" : ""}`], ["Byte rate", `${d.getUint32(8, true)} bytes/s (${Math.round(d.getUint32(8, true) * 8 / 1000)} kbps)`], ["Block align", `${blockAlign} bytes`]);
    }
    else if (id === "data") { dataBytes = size; stream.push(["Audio data", `${bytesText(size)} from byte ${p + 8}`]); }
    else if (id === "fact") stream.push(["Sample count (fact)", String(dvOf(await body()).getUint32(0, true))]);
    else if (id === "LIST") {
      const u = await body(), kind = cc(u, 0); let q = 4;
      while (q + 8 <= u.length) {
        const sid = cc(u, q), sl = dvOf(u).getUint32(q + 4, true), b = u.subarray(q + 8, q + 8 + sl);
        if (kind === "INFO") tags.push([`${INFO[sid] || "Text"} (${sid})`, clean(utf(b))]);
        else if (sid === "labl" || sid === "note") music.push([`Cue ${dvOf(b).getUint32(0, true)} ${sid === "labl" ? "label" : "note"}`, clean(utf(b.subarray(4)))]);
        else other.push([`${kind} / ${sid}`, bytesText(sl)]);
        q += 8 + sl + (sl & 1);
      }
    }
    else if (id === "bext") bwf.push(...bext(await body(), rate));
    else if (id === "iXML" || id === "axml" || id === "_PMX" || id === "aXML") tags.push([{ iXML: "iXML", _PMX: "XMP" }[id] || "AXML", clean(utf(await body(1048576)))]);
    else if (id === "cue ") { const u = await body(), d = dvOf(u), n = d.getUint32(0, true), at = []; for (let i = 0; i < n && 4 + i * 24 + 24 <= u.length; i++) at.push(rate ? clock(d.getUint32(4 + i * 24 + 20, true) / rate) : String(d.getUint32(4 + i * 24 + 20, true))); music.push(["Cue points", `${n}${at.length ? ": " + at.join(", ") : ""}`]); }
    else if (id === "smpl") {
      const u = await body(), d = dvOf(u), n = d.getUint32(28, true);
      music.push(["Sampler root note", NOTE(d.getUint32(12, true))]);
      for (let i = 0; i < n && 36 + i * 24 + 24 <= u.length; i++) { const a = d.getUint32(36 + i * 24 + 8, true), b = d.getUint32(36 + i * 24 + 12, true); music.push([`Loop ${i + 1}`, rate ? `${clock(a / rate)} to ${clock(b / rate)} (samples ${a}-${b})` : `samples ${a}-${b}`]); }
    }
    else if (id === "inst") { const u = await body(); music.push(["Instrument", `root ${NOTE(u[0])}, tune ${dvOf(u).getInt8(1)} cents, gain ${dvOf(u).getInt8(2)} dB, notes ${u[3]}-${u[4]}, velocity ${u[5]}-${u[6]}`]); }
    else if (id === "acid") { const d = dvOf(await body()), fl = d.getUint32(0, true); music.push(["ACID", `${fl & 1 ? "one-shot" : "loop"}${fl & 2 ? `, root ${NOTE(d.getUint16(4, true))}` : ""}, ${d.getUint32(12, true)} beats, ${d.getUint16(16, true)}/${d.getUint16(18, true)}, ${d.getFloat32(20, true).toFixed(2)} BPM`]); }
    else if (id === "id3 " || id === "ID3 ") { const t = id3v2(await body()); if (t) out.push({ title: "ID3 tag (inside the file)", rows: t.rows }); }
    else if (id === "JUNK" || id === "PAD " || id === "FLLR" || id === "junk") other.push([`Padding (${id.trim()})`, bytesText(size)]);
    else { const u = await body(256); other.push([`Chunk “${id}”`, bytesText(size) + (printable(u) && size <= 256 ? `: ${clean(lat(u))}` : "")]); }
    p += 8 + size + (size & 1);
  }
  if (rate && blockAlign && dataBytes) stream.push(["Length", `${clock(dataBytes / blockAlign / rate)} (${Math.floor(dataBytes / blockAlign)} samples)`]);
  if (stream.length) out.push({ title: rf64 ? "RF64 / WAV stream" : "WAV stream", rows: stream });
  if (tags.length) out.push({ title: "Tags (INFO, XML)", rows: tags });
  if (bwf.length) out.push({ title: "Broadcast Wave (bext)", rows: bwf });
  if (music.length) out.push({ title: "Cues, loops, tempo", rows: music });
  if (other.length) out.push({ title: "Other chunks", rows: other });
}
function ext80(d, o) { const e = d.getUint16(o) & 0x7FFF, hi = d.getUint32(o + 2), lo = d.getUint32(o + 6); return e === 0 && !hi && !lo ? 0 : (hi * 4294967296 + lo) * Math.pow(2, e - 16383 - 63); }
async function aiff(blob, out, form) {
  const stream = [["Stream", form === "AIFC" ? "AIFF-C" : "AIFF"]], tags = [], other = [];
  let p = 12;
  while (p + 8 <= blob.size) {
    const h = await grab(blob, p, 8), id = cc(h, 0), size = dvOf(h).getUint32(4);
    if (!/^[\x20-\x7e]{4}$/.test(id)) break;
    const body = async (max = 4 * 1048576) => grab(blob, p + 8, Math.min(size, max));
    if (id === "COMM") {
      const u = await body(), d = dvOf(u), ch = d.getUint16(0), frames = d.getUint32(2), bits = d.getUint16(6), rate = ext80(d, 8);
      stream.push(["Sample rate", `${Math.round(rate)} Hz`], ["Channels", String(ch)], ["Bit depth", `${bits}-bit`]);
      if (form === "AIFC" && u.length >= 22) stream.push(["Compression", `${cc(u, 18)}${u.length > 23 ? " " + clean(lat(u.subarray(23, 23 + u[22]))) : ""}`]);
      if (rate) stream.push(["Length", `${clock(frames / rate)} (${frames} samples)`]);
    }
    else if (id === "SSND") stream.push(["Audio data", `${bytesText(size)} from byte ${p + 16}`]);
    else if (id === "NAME" || id === "AUTH" || id === "(c) " || id === "ANNO") tags.push([{ NAME: "Title", AUTH: "Author", "(c) ": "Copyright", ANNO: "Note" }[id] + ` (${id.trim()})`, clean(utf(await body()))]);
    else if (id === "ID3 " || id === "id3 ") { const t = id3v2(await body()); if (t) out.push({ title: "ID3 tag (inside the file)", rows: t.rows }); }
    else if (id === "MARK") other.push(["Markers", String(dvOf(await body()).getUint16(0))]);
    else if (id === "INST") { const u = await body(); other.push(["Instrument", `root ${NOTE(u[0])}, tune ${dvOf(u).getInt8(1)} cents, notes ${u[2]}-${u[3]}, velocity ${u[4]}-${u[5]}, gain ${dvOf(u).getInt16(6)} dB`]); }
    else other.push([`Chunk “${id}”`, bytesText(size)]);
    p += 8 + size + (size & 1);
  }
  out.push({ title: "AIFF stream", rows: stream });
  if (tags.length) out.push({ title: "Tags", rows: tags });
  if (other.length) out.push({ title: "Other chunks", rows: other });
}
// ---------------------------------------------------------------- FLAC, Ogg
function vorbisComments(u, start) {
  const d = dvOf(u), rows = []; let p = start;
  const vl = d.getUint32(p, true); rows.push(["Written by (vendor)", clean(utf(u.subarray(p + 4, p + 4 + vl)))]); p += 4 + vl;
  const n = d.getUint32(p, true); p += 4;
  for (let i = 0; i < n && p + 4 <= u.length; i++) {
    const len = d.getUint32(p, true); p += 4; const kv = utf(u.subarray(p, Math.min(u.length, p + len))); p += len;
    const eq = kv.indexOf("="), k = eq < 0 ? kv : kv.slice(0, eq), v = eq < 0 ? "" : kv.slice(eq + 1);
    rows.push([k, /^METADATA_BLOCK_PICTURE$|^COVERART$/i.test(k) ? `picture, ${bytesText(Math.round(v.length * 3 / 4))}` : clean(v)]);
  }
  return rows;
}
async function flac(blob, out, at) {
  const stream = [["Stream", "FLAC"]], other = [];
  let p = at + 4;
  for (let guard = 0; guard < 200 && p + 4 <= blob.size; guard++) {
    const h = await grab(blob, p, 4), last = h[0] & 0x80, type = h[0] & 0x7f, len = (h[1] << 16) | (h[2] << 8) | h[3];
    const body = async (max = 8 * 1048576) => grab(blob, p + 4, Math.min(len, max));
    if (type === 0) {
      const u = await body(), d = dvOf(u), rate = (d.getUint32(10) >>> 12), ch = ((u[12] >> 1) & 7) + 1, bits = (((u[12] & 1) << 4) | (u[13] >> 4)) + 1, total = (u[13] & 15) * 4294967296 + d.getUint32(14);
      stream.push(["Sample rate", `${rate} Hz`], ["Channels", String(ch)], ["Bit depth", `${bits}-bit`], ["Length", rate && total ? `${clock(total / rate)} (${total} samples)` : "not written"],
        ["Block size", `${d.getUint16(0)}-${d.getUint16(2)} samples`], ["Frame size", `${(u[4] << 16) | (u[5] << 8) | u[6]}-${(u[7] << 16) | (u[8] << 8) | u[9]} bytes`], ["Audio MD5", u.subarray(18, 34).some(x => x) ? hex(u.subarray(18, 34)) : "not written"]);
    }
    else if (type === 4) out.push({ title: "Tags (Vorbis comments)", rows: vorbisComments(await body(), 0) });
    else if (type === 6) {
      const u = await body(64 * 1024), d = dvOf(u); let q = 4; const ml = d.getUint32(q), mime = lat(u.subarray(q + 4, q + 4 + ml)); q += 4 + ml; const dl = d.getUint32(q), desc = clean(utf(u.subarray(q + 4, q + 4 + dl))); q += 4 + dl;
      other.push(["Picture", `${PIC[d.getUint32(0)] || "Type " + d.getUint32(0)}, ${mime}, ${d.getUint32(q)}×${d.getUint32(q + 4)}, ${bytesText(d.getUint32(q + 16))}${desc ? ", “" + desc + "”" : ""}`]);
    }
    else if (type === 1) other.push(["Padding", bytesText(len)]);
    else if (type === 2) other.push(["Application data", `“${lat(await body(4))}”, ${bytesText(len - 4)}`]);
    else if (type === 3) other.push(["Seek table", `${Math.floor(len / 18)} points`]);
    else if (type === 5) { const u = await body(400); other.push(["Cue sheet", `${clean(lat(u.subarray(0, 128))) || "no catalog number"}, ${u[395]} tracks`]); }
    else other.push([`Block type ${type}`, bytesText(len)]);
    p += 4 + len; if (last) break;
  }
  stream.push(["Audio data", `${bytesText(blob.size - p)} from byte ${p}`]);
  out.splice(1, 0, { title: "FLAC stream", rows: stream });
  if (other.length) out.push({ title: "Other blocks", rows: other });
}
function ogg(u, out) {
  const find = (s, from = 0) => { outer: for (let i = from; i + s.length <= u.length; i++) { for (let k = 0; k < s.length; k++) if (u[i + k] !== s.charCodeAt(k)) continue outer; return i; } return -1; };
  const d = dvOf(u), stream = [];
  let i = find("OpusHead"), tagAt = -1;
  if (i >= 0) {
    stream.push(["Stream", `Opus in Ogg (version ${u[i + 8]})`], ["Channels", String(u[i + 9])], ["Pre-skip", `${d.getUint16(i + 10, true)} samples`], ["Original sample rate", `${d.getUint32(i + 12, true)} Hz (Opus always plays at 48000 Hz)`], ["Output gain", `${(d.getInt16(i + 16, true) / 256).toFixed(2)} dB`]);
    const t = find("OpusTags", i); if (t >= 0) tagAt = t + 8;
  } else if ((i = find("\x01vorbis")) >= 0) {
    const br = o => { const v = d.getInt32(o, true); return v > 0 ? `${Math.round(v / 1000)} kbps` : "not set"; };
    stream.push(["Stream", "Vorbis in Ogg"], ["Channels", String(u[i + 11])], ["Sample rate", `${d.getUint32(i + 12, true)} Hz`], ["Bitrate (max / nominal / min)", `${br(i + 16)} / ${br(i + 20)} / ${br(i + 24)}`]);
    const t = find("\x03vorbis", i); if (t >= 0) tagAt = t + 7;
  } else if ((i = find("\x7fFLAC")) >= 0) stream.push(["Stream", "FLAC in Ogg"]);
  else stream.push(["Stream", "Ogg (codec not recognized)"]);
  out.push({ title: "Ogg stream", rows: stream });
  if (tagAt >= 0) { try { out.push({ title: "Tags (Vorbis comments)", rows: vorbisComments(u, tagAt) }); } catch (_) { out.push({ title: "Tags (Vorbis comments)", rows: [["Tags", "could not be read (they run past the first 4 MB)"]] }); } }
}
// ---------------------------------------------------------------- MP4 / M4A
const ILST = { "©nam": "Title", "©ART": "Artist", aART: "Album artist", "©alb": "Album", "©day": "Date", "©gen": "Genre", gnre: "Genre number", trkn: "Track", disk: "Disc",
  "©too": "Encoder", "©cmt": "Comment", "©wrt": "Composer", "©lyr": "Lyrics", cprt: "Copyright", tmpo: "BPM", cpil: "Compilation", covr: "Cover", "©grp": "Grouping",
  pgap: "Gapless", desc: "Description", ldes: "Long description", "©enc": "Encoded by", "©wrk": "Work", "©mvn": "Movement", sonm: "Title sort", soar: "Artist sort",
  soal: "Album sort", soaa: "Album artist sort", soco: "Composer sort", rtng: "Rating", stik: "Media kind", purd: "Purchase date", apID: "Account", "©pub": "Publisher", "©nrt": "Narrator" };
const mp4Date = s => s ? new Date((s - 2082844800) * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC" : "not set";
function mp4Atoms(u, from, to, fn) { let p = from; const d = dvOf(u); while (p + 8 <= to) { let size = d.getUint32(p), head = 8; const type = lat(u.subarray(p + 4, p + 8)); if (size === 1) { size = d.getUint32(p + 8) * 4294967296 + d.getUint32(p + 12); head = 16; } if (size === 0) size = to - p; if (size < head) break; fn(type, p + head, Math.min(to, p + size), size); p += size; } }
function mp4Moov(u, out, stream, tags, other) {
  const d = dvOf(u);
  const walk = (from, to, path) => mp4Atoms(u, from, to, (type, a, b, size) => {
    const here = path + "/" + type;
    if (type === "mvhd") { const v = u[a], ts = d.getUint32(a + (v ? 20 : 12)), dur = v ? d.getUint32(a + 24) * 4294967296 + d.getUint32(a + 28) : d.getUint32(a + 16); stream.push(["Created", mp4Date(v ? d.getUint32(a + 8) : d.getUint32(a + 4))], ["Modified", mp4Date(v ? d.getUint32(a + 16) : d.getUint32(a + 8))], ["Length", ts ? clock(dur / ts) : "?"]); }
    else if (type === "mdhd") { const v = u[a], l = d.getUint16(a + (v ? 32 : 20)); if (l && l !== 0x55C4) stream.push(["Language", String.fromCharCode(((l >> 10) & 31) + 96, ((l >> 5) & 31) + 96, (l & 31) + 96)]); }
    else if (type === "hdlr") { if (path.endsWith("/mdia")) stream.push(["Track kind", lat(u.subarray(a + 8, a + 12))]); }
    else if (type === "stsd") {
      const fmt = lat(u.subarray(a + 12, a + 16)), e = a + 16;
      stream.push(["Codec", { mp4a: "AAC (mp4a)", alac: "Apple Lossless (alac)", "ac-3": "Dolby Digital (ac-3)", "ec-3": "Dolby Digital Plus (ec-3)", Opus: "Opus", fLaC: "FLAC", ".mp3": "MP3" }[fmt] || fmt]);
      if (e + 28 <= b && /^(mp4a|alac|ac-3|ec-3|Opus|fLaC|\.mp3|sowt|twos|lpcm)$/.test(fmt)) stream.push(["Channels", String(d.getUint16(e + 16))], ["Sample size", `${d.getUint16(e + 18)}-bit`], ["Sample rate", `${d.getUint16(e + 24)} Hz`]);
      const sub = e + 28; if (sub < b) mp4Atoms(u, sub, b, (t2, a2, b2) => { if (t2 === "esds") { for (let k = a2 + 4; k + 13 < b2; k++) if (u[k] === 4) { let q = k + 1; while (u[q] & 0x80) q++; q++; const avg = d.getUint32(q + 9), max = d.getUint32(q + 5); if (avg || max) stream.push(["Bitrate (average / max)", `${Math.round(avg / 1000)} / ${Math.round(max / 1000)} kbps`]); break; } } });
    }
    else if (type === "ilst") mp4Atoms(u, a, b, (key, ia, ib) => {
      let name = ILST[key] ? `${ILST[key]} (${key})` : key, val = [];
      mp4Atoms(u, ia, ib, (t, da, db) => {
        if (t === "mean" || t === "name") { if (t === "name") name = `${utf(u.subarray(da + 4, db))} (----)`; return; }
        if (t !== "data") return;
        const kind = d.getUint32(da) & 0xFFFFFF, v = u.subarray(da + 8, db);
        if (key === "trkn" || key === "disk") val.push(v.length >= 6 ? `${d.getUint16(da + 10)}${d.getUint16(da + 12) ? " of " + d.getUint16(da + 12) : ""}` : hex(v));
        else if (key === "gnre") val.push(GENRES[d.getUint16(da + 8) - 1] || String(d.getUint16(da + 8)));
        else if (kind === 1 || kind === 2 || kind === 4) val.push(clean(utf(v)));
        else if (kind === 13 || kind === 14 || kind === 27) val.push(`${{ 13: "JPEG", 14: "PNG", 27: "BMP" }[kind]} picture, ${bytesText(v.length)}`);
        else if (kind === 21 || kind === 22 || (kind === 0 && v.length <= 8 && key !== "covr")) { let n = 0; for (const x of v) n = n * 256 + x; val.push(String(n)); }
        else val.push(bytesText(v.length));
      });
      tags.push([name, val.join("; ")]);
    });
    else if (/^(trak|mdia|minf|stbl|udta|meta|edts)$/.test(type)) walk(type === "meta" ? a + 4 : a, b, here);
    else if (path.endsWith("/udta") && type !== "meta") { const v = u.subarray(a, b); other.push([`User data “${type}”`, bytesText(size) + (printable(v.subarray(4)) && size < 300 ? `: ${clean(utf(v.subarray(4)))}` : "")]); }
  });
  walk(0, u.length, "");
}
async function mp4(blob, out) {
  const stream = [], tags = [], other = [];
  let p = 0;
  for (let guard = 0; guard < 200 && p + 8 <= blob.size; guard++) {
    const h = await grab(blob, p, 16), d = dvOf(h), type = lat(h.subarray(4, 8)); let size = d.getUint32(0), head = 8;
    if (size === 1) { size = d.getUint32(8) * 4294967296 + d.getUint32(12); head = 16; } if (size === 0) size = blob.size - p; if (size < head) break;
    if (type === "ftyp") { const u = await grab(blob, p + 8, Math.min(size - 8, 256)), brands = []; for (let i = 8; i + 4 <= u.length; i += 4) { const b = lat(u.subarray(i, i + 4)).trim(); if (b && b !== lat(u.subarray(0, 4)).trim() && !brands.includes(b)) brands.push(b); } stream.push(["File brand", `${lat(u.subarray(0, 4)).trim()}${brands.length ? " (also " + brands.join(", ") + ")" : ""}`]); }
    else if (type === "moov") { if (size <= 48 * 1048576) mp4Moov(await grab(blob, p + head, size - head), out, stream, tags, other); else other.push(["Index (moov)", `${bytesText(size)}: too large to read`]); }
    else if (type === "mdat") stream.push(["Audio data", `${bytesText(size)} from byte ${p + head}`]);
    else other.push([`Box “${type}”`, bytesText(size)]);
    p += size;
  }
  out.push({ title: "MP4 stream", rows: stream });
  if (tags.length) out.push({ title: "Tags (iTunes style)", rows: tags });
  if (other.length) out.push({ title: "Other boxes", rows: other });
}
// ---------------------------------------------------------------- MIDI
function midi(u, out) {
  const d = dvOf(u), rows = [["Stream", `Standard MIDI file, format ${d.getUint16(8)}`], ["Tracks", String(d.getUint16(10))]], div = d.getUint16(12), text = [];
  rows.push(["Resolution", div & 0x8000 ? `${256 - (div >> 8)} frames/s, ${div & 255} ticks per frame` : `${div} ticks per quarter note`]);
  const KIND = { 1: "Text", 2: "Copyright", 3: "Track name", 4: "Instrument", 5: "Lyric", 6: "Marker", 7: "Cue" };
  let p = 8 + d.getUint32(4), tr = 0, lyrics = 0; const tempos = [];
  while (p + 8 <= u.length && cc(u, p) === "MTrk" && text.length < 400) {
    const end = Math.min(u.length, p + 8 + d.getUint32(p + 4)); let q = p + 8, run = 0; tr++;
    const vlq = () => { let v = 0; for (let k = 0; k < 4 && q < end; k++) { const b = u[q++]; v = (v << 7) | (b & 127); if (!(b & 128)) break; } return v; };
    while (q < end) {
      vlq(); let s = u[q];
      if (s === 0xFF) { const t = u[q + 1]; q += 2; const len = vlq(), b = u.subarray(q, q + len); q += len;
        if (t === 5) lyrics++;
        else if (KIND[t]) text.push([`${KIND[t]} (track ${tr})`, clean(utf(b))]);
        else if (t === 0x51 && len === 3) tempos.push(60000000 / ((b[0] << 16) | (b[1] << 8) | b[2]));
        else if (t === 0x58 && len >= 2) text.push([`Time signature (track ${tr})`, `${b[0]}/${1 << b[1]}`]);
        else if (t === 0x59 && len >= 2) { const sf = b[0] > 127 ? b[0] - 256 : b[0]; text.push([`Key signature (track ${tr})`, `${Math.abs(sf)} ${sf < 0 ? "flats" : "sharps"}, ${b[1] ? "minor" : "major"}`]); }
      } else if (s === 0xF0 || s === 0xF7) { q++; q += vlq(); }
      else { if (s & 0x80) { run = s; q++; } else s = run; q += (s & 0xF0) === 0xC0 || (s & 0xF0) === 0xD0 ? 1 : 2; }
    }
    p = end;
  }
  if (tempos.length === 1) text.push(["Tempo", `${tempos[0].toFixed(2)} BPM`]);
  else if (tempos.length) text.push(["Tempo", `starts at ${tempos[0].toFixed(2)} BPM, ${tempos.length - 1} changes, ${Math.min(...tempos).toFixed(2)} to ${Math.max(...tempos).toFixed(2)} BPM`]);
  if (lyrics) text.push(["Lyric events", String(lyrics)]);
  const seen = new Set(), few = text.filter(([k, v]) => { const key = k + v; if (seen.has(key)) return false; seen.add(key); return true; });
  out.push({ title: "MIDI file", rows }); if (few.length) out.push({ title: "Names, tempo, text", rows: few.slice(0, 200) });
}

export async function readMeta(blob, name) {
  const out = [{ title: "File", rows: [["Name", name], ["Size", blob.size < 1024 ? bytesText(blob.size) : `${bytesText(blob.size)} (${blob.size.toLocaleString("en-US")} bytes)`]] }];
  if (blob.lastModified) out[0].rows.push(["Changed", new Date(blob.lastModified).toLocaleString("en-US")]);
  const head = await grab(blob, 0, Math.min(blob.size, 4 * 1048576));
  if (head.length < 12) { out[0].rows.push(["Kind", "too short to be a sound file"]); return out; }
  const magic = cc(head, 0), kind = k => out[0].rows.push(["Kind", k]);
  try {
    if ((magic === "RIFF" || magic === "RF64" || magic === "BW64") && cc(head, 8) === "WAVE") { kind(magic === "RIFF" ? "WAV (RIFF)" : `WAV (${magic})`); await riff(blob, out, magic !== "RIFF"); }
    else if (magic === "FORM" && /^AIF[FC]$/.test(cc(head, 8))) { kind(cc(head, 8) === "AIFC" ? "AIFF-C" : "AIFF"); await aiff(blob, out, cc(head, 8)); }
    else if (magic === "fLaC") { kind("FLAC"); await flac(blob, out, 0); }
    else if (magic === "OggS") { kind("Ogg"); ogg(head, out); }
    else if (cc(head, 4) === "ftyp") { kind("MP4 / M4A"); await mp4(blob, out); }
    else if (magic === "MThd") { kind("MIDI"); midi(new Uint8Array(await blob.slice(0, Math.min(blob.size, 16 * 1048576)).arrayBuffer()), out); }
    else {
      // MP3, or AAC as a bare stream: an ID3v2 tag may come first, an APE tag and an ID3v1 tag last
      let start = 0;
      const t2 = id3v2(head);
      if (t2) { start = t2.length; out.push({ title: "ID3v2 tag", rows: t2.rows }); }
      const first = start + 16384 <= head.length ? head.subarray(start) : await grab(blob, start, 262144);
      if (cc(first, 0) === "fLaC") { kind("FLAC (after an ID3 tag)"); await flac(blob, out, start); return out; }
      const tail = await grab(blob, blob.size - 65536, 65536), v1 = id3v1(tail.subarray(Math.max(0, tail.length - 128)));
      let apeAt = -1; for (const off of [tail.length - 32, tail.length - 160]) if (off >= 0 && lat(tail.subarray(off, off + 8)) === "APETAGEX") apeAt = off;
      const audio = blob.size - start - (v1 ? 128 : 0);
      const a = adts(first), m = a ? null : mpegStream(first, audio);
      if (a) { kind("AAC (ADTS)"); out.push({ title: "AAC stream", rows: a }); }
      else if (m) { kind("MP3"); m.push(["Audio data", `${bytesText(audio)} from byte ${start}`]); out.splice(1, 0, { title: "MP3 stream", rows: m }); }
      else kind("not recognized");
      if (apeAt >= 0) out.push({ title: "APE tag", rows: apeTag(tail, apeAt) });
      if (v1) out.push({ title: "ID3v1 tag (at the end)", rows: v1.length ? v1 : [["Tag", "present, empty"]] });
    }
  } catch (err) { out.push({ title: "Not everything could be read", rows: [["Stopped at", String(err && err.message || err)]] }); }
  if (!out.some(s => /tag|Tags|Broadcast/i.test(s.title))) out.push({ title: "Tags", rows: [["Tags", "none in this file"]] });
  return out;
}
