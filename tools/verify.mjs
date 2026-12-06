// Live smoke test: runs the module handlers against JKAnime with a fetchv2 shim.
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../tatami-hispano/index.js", import.meta.url), "utf8");

function fetchv2(url, headers = {}, method = "GET", body = null, options = {}) {
  return fetch(url, {
    method,
    headers,
    body,
    redirect: options.followRedirects === false ? "manual" : "follow",
  })
    .then(async (res) => {
      const text = await res.text();
      const hdrs = {};
      res.headers.forEach((v, k) => { hdrs[k] = v; });
      return {
        status: res.status,
        ok: res.ok,
        headers: hdrs,
        body: text,
        bodyBytes: text.length,
        bodyDropped: false,
        text: async () => text,
        json: async () => JSON.parse(text),
      };
    })
    .catch((err) => ({ status: 0, ok: false, error: String(err) }));
}

const sandbox = { fetchv2, console };
vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: "index.js" });

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`);
  if (!ok) failures++;
}

function playlistFirstSegment(text) {
  const line = text.split(/\r?\n/).find((l) => /^https?:\/\//.test(l));
  return line || "";
}

console.log("== search");
const results = await sandbox.searchResults("berserk");
const berserk = results.find((r) => r.href === "https://jkanime.net/berserk/");
check("search('berserk') returns results", results.length > 0, `${results.length} cards`);
check("search finds Berserk 1997 first", results[0] && results[0].href === "https://jkanime.net/berserk/", results[0] && results[0].title);
check("cards carry poster", !!(berserk && berserk.image.startsWith("https://")));

const multi = await sandbox.searchResults("fullmetal alchemist");
check("search with two words works", multi.length > 0, `${multi.length} cards`);

console.log("== details");
const details = await sandbox.extractDetails("https://jkanime.net/berserk/");
check("details title", details.title === "Berserk", details.title);
check("details description", details.description.length > 40, `${details.description.length} chars`);
check("details poster", details.image.startsWith("https://"));

console.log("== episodes");
const episodes = await sandbox.extractEpisodes("https://jkanime.net/berserk/");
check("berserk has 25 episodes", episodes.length === 25, `${episodes.length}`);
check("episode 1 href", episodes[0].href === "https://jkanime.net/berserk/1/", episodes[0].href);
check("berserk is sub-only", episodes[0].subAvailable === true && episodes[0].dubAvailable === false);

console.log("== stream");
for (const n of [1, 25]) {
  const stream = await sandbox.extractStreamUrl(`https://jkanime.net/berserk/${n}/`, "sub");
  check(`ep ${n} returns hls`, stream.streamType === "hls" && /\.m3u8/.test(stream.url));
  const playlist = await fetch(stream.url);
  const text = await playlist.text();
  check(`ep ${n} playlist is HLS`, playlist.status === 200 && text.startsWith("#EXTM3U"));
  const segment = await fetch(playlistFirstSegment(text));
  const bytes = (await segment.arrayBuffer()).byteLength;
  check(`ep ${n} first segment downloads`, segment.status === 200 && bytes > 1000, `${bytes} bytes`);
}

console.log("== language guard");
let dubThrew = false;
try {
  await sandbox.extractStreamUrl("https://jkanime.net/berserk/1/", "dub");
} catch {
  dubThrew = true;
}
check("sub-only title rejects dub", dubThrew);
const dbz = await sandbox.extractStreamUrl("https://jkanime.net/dragon-ball-z/1/", "dub");
check("latino title resolves for dub", dbz.streamType === "hls");

console.log("== film and long series");
const film = await sandbox.extractEpisodes("https://jkanime.net/mononoke-hime/");
check("film lists one episode", film.length === 1, `${film.length}`);
const filmStream = await sandbox.extractStreamUrl(film[0].href, "sub");
check("film stream resolves", filmStream.streamType === "hls");
const longSeries = await sandbox.extractEpisodes("https://jkanime.net/one-piece/");
check("one piece episode count", longSeries.length > 1100, `${longSeries.length}`);

console.log("== home");
const home = await sandbox.discoveryHome();
const latest = home.sections[0];
check("home has a section", !!latest, `${home.sections.length} sections`);
check("home section has >= 10 series", latest && latest.items.length >= 10, latest && `${latest.items.length} items`);
check("home items are series refs", latest && latest.items.every((i) => /^https:\/\/jkanime\.net\/[a-z0-9-]+\/$/.test(i.href) && i.image.startsWith("https://")));
const homeDetails = await sandbox.extractDetails(latest.items[0].href);
check("home item opens details", !!homeDetails.title, homeDetails.title);
const feed = await sandbox.discoveryFeed("latest", 1);
check("feed returns items", feed.items.length >= 10 && feed.hasMore === false, `${feed.items.length}`);

console.log(`\n${failures === 0 ? "ALL PASSED" : failures + " FAILURE(S)"}`);
process.exit(failures === 0 ? 0 : 1);
