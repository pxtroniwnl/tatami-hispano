// Tatami Hispano - JKAnime (Spanish) adapter for Synthetiq Player.
// Contract V3: searchResults -> extractDetails -> extractEpisodes -> extractStreamUrl, plus discoveryHome/discoveryFeed.

var BASE = "https://jkanime.net";
var UA = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36";
var MAX_EPISODES = 3000;

function decodeEntities(s) {
  return String(s)
    .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(Number(n)); })
    .replace(/&#x([0-9a-fA-F]+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 16)); })
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function stripTags(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function b64decode(input) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var s = String(input).replace(/[^A-Za-z0-9+/]/g, "");
  var out = "";
  var buffer = 0;
  var bits = 0;
  for (var i = 0; i < s.length; i++) {
    var v = chars.indexOf(s.charAt(i));
    if (v < 0) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

async function getText(url) {
  var response = await fetchv2(url, { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" }, "GET");
  if (response.status === 0) throw new Error("JKAnime unreachable: " + (response.error || "transport failed"));
  if (!response.ok) throw new Error("JKAnime HTTP " + response.status);
  if (response.bodyDropped) throw new Error("JKAnime response too large");
  return await response.text();
}

async function existsEpisode(url) {
  var response = await fetchv2(url, { "User-Agent": UA }, "HEAD");
  if (response.status === 0) throw new Error("JKAnime unreachable while counting episodes");
  return response.status === 200;
}

// Some long-running shows render "Episodios: 0"; find the last episode with HEAD probes.
// shortcut: no PHP session cookie dance, so a show whose last entries are missing overcounts.
var countedEpisodes = {};

async function countByProbe(ref) {
  if (countedEpisodes[ref]) return countedEpisodes[ref];
  var hi = 64;
  while (hi <= 5000 && (await existsEpisode(ref + hi + "/"))) hi *= 2;
  if (hi > 5000) hi = 5000;
  var lo = 1;
  while (lo < hi) {
    var mid = Math.floor((lo + hi + 1) / 2);
    if (await existsEpisode(ref + mid + "/")) lo = mid;
    else hi = mid - 1;
  }
  countedEpisodes[ref] = lo;
  return lo;
}

function seriesRef(ref) {
  var value = String(ref || "").trim();
  if (!/^https:\/\/jkanime\.net\/[a-z0-9-]+\/$/.test(value)) {
    throw new Error("Unsupported JKAnime reference");
  }
  return value;
}

function pageLanguage(html) {
  var select = html.match(/<select[^>]*id="deflang"[^>]*>([\s\S]*?)<\/select>/);
  return select ? stripTags(select[1]) : "";
}

function firstMatch(html, re) {
  var m = html.match(re);
  return m ? m[1] : "";
}

globalThis.searchResults = async function (query) {
  var term = String(query || "").trim();
  if (!term) return [];
  var url = BASE + "/buscar/" + encodeURIComponent(term).replace(/%20/g, "+") + "/";
  var html = await getText(url);
  var marker = html.indexOf("row page_directorio");
  var scope = marker >= 0 ? html.slice(marker) : html;
  var re = /<div class="anime__item">\s*<a\s+href="(https:\/\/jkanime\.net\/[^"]+)"[\s\S]*?data-setbg="([^"]*)"[\s\S]*?<h5>\s*<a[^>]*>([\s\S]*?)<\/a>\s*<\/h5>/g;
  var seen = {};
  var cards = [];
  var m;
  while ((m = re.exec(scope)) !== null) {
    var href = m[1];
    if (!/^https:\/\/jkanime\.net\/[a-z0-9-]+\/$/.test(href)) continue;
    if (seen[href]) continue;
    seen[href] = true;
    cards.push({
      id: href,
      href: href,
      title: stripTags(m[3]),
      image: m[2] ? m[2] : "",
    });
    if (cards.length >= 40) break;
  }
  return cards;
};

globalThis.extractDetails = async function (itemRef) {
  var ref = seriesRef(itemRef);
  var html = await getText(ref);
  var ogTitle = firstMatch(html, /property="og:title" content="([^"]*)"/);
  var title = ogTitle ? stripTags(ogTitle.split(" - anime ")[0]) : stripTags(firstMatch(html, /<h3>([\s\S]*?)<\/h3>/));
  var description = stripTags(firstMatch(html, /<p class="scroll">([\s\S]*?)<\/p>/));
  if (!description) description = stripTags(firstMatch(html, /<meta name="description" content="([^"]*)"/));
  return {
    id: ref,
    href: ref,
    title: title,
    description: description,
    image: firstMatch(html, /property="og:image" content="([^"]*)"/),
  };
};

globalThis.extractEpisodes = async function (itemRef) {
  var ref = seriesRef(itemRef);
  var html = await getText(ref);
  var total = Number(firstMatch(html, /Episodios:\s*<\/span>\s*(\d+)/));
  var languages = stripTags(firstMatch(html, /Idiomas:\s*<\/span>([\s\S]*?)<\/li>/));
  var hasDub = /latino|castellano/i.test(languages);
  var hasSub = /japones|japonés|sub/i.test(languages);
  if (!total) total = await countByProbe(ref);
  if (!total) throw new Error("No se pudo determinar la lista de episodios");
  if (total > MAX_EPISODES) total = MAX_EPISODES;
  var episodes = [];
  for (var n = 1; n <= total; n++) {
    episodes.push({
      number: n,
      href: ref + n + "/",
      title: "Episodio " + n,
      subAvailable: hasSub,
      dubAvailable: hasDub,
    });
  }
  return episodes;
};

globalThis.extractStreamUrl = async function (episodeHref, language) {
  var href = String(episodeHref || "").trim();
  if (!/^https:\/\/jkanime\.net\/[a-z0-9-]+\/(\d+\/)?$/.test(href)) {
    throw new Error("Unsupported JKAnime episode reference");
  }
  var html = await getText(href);
  var languages = pageLanguage(html);
  if (/dub/i.test(String(language || "")) && !/latino|castellano/i.test(languages)) {
    throw new Error("Este episodio no tiene doblaje en la fuente");
  }
  var player = firstMatch(html, /(https:\/\/jkanime\.net\/jkplayer\/um\?[^"']+)/);
  if (!player) throw new Error("Este episodio no tiene reproductor JKAnime disponible");
  // shortcut: only JKAnime's own HLS route; external hosts (VOE, Filemoon, Mega) are not decoded.
  var playerHtml = await getText(decodeEntities(player));
  var re = /atob\('([A-Za-z0-9+/=]+)'\)/g;
  var m;
  while ((m = re.exec(playerHtml)) !== null) {
    var decoded = b64decode(m[1]);
    if (/^https:\/\/[^\s"'<>]+\.m3u8(\?[^\s"'<>]*)?$/.test(decoded)) {
      return { url: decoded, streamType: "hls", headers: {}, subtitles: [], isLive: false };
    }
  }
  throw new Error("No se encontró un HLS en el reproductor de la fuente");
};

// Home: latest-episode cards from the "animes" tab of the JKAnime front page, mapped to series refs.
async function homeCards() {
  var html = await getText(BASE + "/");
  var start = html.indexOf('id="animes"');
  if (start < 0) return [];
  var end = html.indexOf('class="tab-pane', start + 20);
  var scope = html.slice(start, end > 0 ? end : undefined);
  var re = /<a href="https:\/\/jkanime\.net\/([a-z0-9-]+)\/[^"]*"[\s\S]*?data-animepic="([^"]*)"[\s\S]*?<h5 class="strlimit card-title">([\s\S]*?)<\/h5>/g;
  var seen = {};
  var cards = [];
  var m;
  while ((m = re.exec(scope)) !== null) {
    if (seen[m[1]]) continue;
    seen[m[1]] = true;
    var href = BASE + "/" + m[1] + "/";
    cards.push({ id: href, href: href, title: stripTags(m[3]), image: m[2] });
    if (cards.length >= 30) break;
  }
  return cards;
}

globalThis.discoveryHome = async function () {
  try {
    var items = await homeCards();
    if (!items.length) return { sections: [] };
    return {
      sections: [
        { id: "th-latest", title: "Últimos episodios", style: "poster", items: items, viewAll: { mode: "feed", feedId: "latest" } },
      ],
    };
  } catch (_) {
    return { sections: [] };
  }
};

// shortcut: single page only, the JKAnime front page does not paginate; use /directorio if "ver todo" needs more.
globalThis.discoveryFeed = async function (feedId, page) {
  return { feedId: feedId || "latest", page: 1, items: await homeCards(), hasMore: false };
};
