const DEFAULT_X_POSTS = [
    "https://x.com/TheSyntaxSinner/status/2067444285226819907",
    "https://x.com/TheSyntaxSinner/status/2067236343080771893",
    "https://x.com/TheSyntaxSinner/status/2066491623048098037",
    "https://x.com/TheSyntaxSinner/status/2066183539574661256",
    "https://x.com/TheSyntaxSinner/status/2065649578628780342"
];

const SUBSTACK_FEED_URL = "https://sriyadav.substack.com/feed?tag=tech";
const SUBSTACK_CACHE_KEY = "substack_tech_rss_cache_v1";
const X_OEMBED_CACHE_KEY = "x_oembed_cache_v1";
const SUBSTACK_TTL_MS = 60 * 60 * 1000;

function decodeEntities(str = "") {
    return str
        .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripTags(html = "") {
    return decodeEntities(
        html
            .replace(/<br\s*\/?>/gi, " ")
            .replace(/<[^>]+>/g, " ")
    )
        .replace(/\s+([.,!?;:])/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
}

function normalizeEntry(entry) {
    if (typeof entry === "string") {
        return { url: entry.trim(), note: "" };
    }
    if (entry && typeof entry === "object" && typeof entry.url === "string") {
        return {
            url: entry.url.trim(),
            note: typeof entry.note === "string" ? entry.note.trim() : ""
        };
    }
    return null;
}

function extractHandle(url) {
    const match = url.match(/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\//i);
    if (!match) return "@TheSyntaxSinner";
    const raw = match[1];
    return raw.toLowerCase() === "thesyntaxsinner" ? "@TheSyntaxSinner" : `@${raw}`;
}

async function resolveXPost(entry, cache) {
    const base = {
        url: entry.url,
        handle: extractHandle(entry.url),
        date: "",
        text: entry.note || ""
    };

    if (entry.note) {
        return base;
    }

    if (cache[entry.url]?.text) {
        return {
            ...base,
            date: cache[entry.url].date || "",
            text: cache[entry.url].text
        };
    }

    try {
        const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(entry.url)}&omit_script=true`;
        const res = await fetch(oembedUrl, {
            headers: { "User-Agent": "srinivasa-dev/1.0" }
        });
        if (!res.ok) return base;
        const data = await res.json();
        const rawHtml = data?.html || "";
        const pMatch = rawHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
        let text = pMatch ? stripTags(pMatch[1]) : "";
        text = text.replace(/\s*(?:pic\.twitter\.com|https:\/\/t\.co)\/\S+$/i, "").trim();

        const linkMatches = [...rawHtml.matchAll(/<a [^>]*>([^<]+)<\/a>/gi)];
        const date = linkMatches.length ? decodeEntities(linkMatches[linkMatches.length - 1][1]).trim() : "";

        if (text) {
            cache[entry.url] = { text, date, cachedAt: Date.now() };
        }
        return { ...base, date, text };
    } catch {
        return base;
    }
}

function formatDate(rawDate) {
    if (!rawDate) return "";
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return rawDate;
    return parsed.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
    });
}

async function getFeaturedSubstackArticle(env) {
    let cached = null;
    if (env.X_POSTS_KV) {
        try {
            const raw = await env.X_POSTS_KV.get(SUBSTACK_CACHE_KEY);
            if (raw) {
                cached = JSON.parse(raw);
                if (cached?.article && Date.now() - (cached.cachedAt || 0) < SUBSTACK_TTL_MS) {
                    return cached.article;
                }
            }
        } catch {
            // Ignore KV read errors
        }
    }

    try {
        const res = await fetch(SUBSTACK_FEED_URL, {
            headers: { "User-Agent": "Mozilla/5.0" }
        });
        if (!res.ok) throw new Error("Substack feed unavailable");
        const xml = await res.text();
        const itemMatch = xml.match(/<item>([\s\S]*?)<\/item>/i);
        if (!itemMatch) throw new Error("No Substack tech items found");
        const itemXml = itemMatch[1];

        const titleMatch = itemXml.match(/<title>([\s\S]*?)<\/title>/i);
        const linkMatch = itemXml.match(/<link>([\s\S]*?)<\/link>/i);
        const pubMatch = itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
        const descMatch = itemXml.match(/<description>([\s\S]*?)<\/description>/i);
        const contentMatch = itemXml.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i);

        const title = titleMatch ? decodeEntities(titleMatch[1]).trim() : "";
        const rawUrl = linkMatch ? decodeEntities(linkMatch[1]).trim() : "";
        const url = rawUrl.split("?")[0];
        const date = pubMatch ? formatDate(decodeEntities(pubMatch[1]).trim()) : "";

        let excerpt = descMatch ? stripTags(descMatch[1]) : "";
        if (excerpt.length < 20 && contentMatch) {
            const contentHtml = decodeEntities(contentMatch[1]);
            const paraMatches = [...contentHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
            const chunks = [];
            for (const m of paraMatches) {
                const clean = stripTags(m[1]);
                if (clean.length >= 20) chunks.push(clean);
                if (chunks.join(" ").length >= 145) break;
            }
            excerpt = chunks.join(" ");
        }
        if (excerpt.length > 195) {
            excerpt = excerpt.slice(0, 192).replace(/\s+\S*$/, "") + "…";
        }

        const rawTags = [...itemXml.matchAll(/<category>([\s\S]*?)<\/category>/gi)]
            .map(m => decodeEntities(m[1]).trim())
            .filter(Boolean)
            .slice(0, 3);
        const tags = rawTags.length ? rawTags : ["Tech"];

        if (!title || !url) throw new Error("Incomplete Substack item");

        const article = { title, excerpt, date, url, tags };
        if (env.X_POSTS_KV) {
            try {
                await env.X_POSTS_KV.put(
                    SUBSTACK_CACHE_KEY,
                    JSON.stringify({ article, cachedAt: Date.now() })
                );
            } catch {
                // Ignore KV write errors
            }
        }
        return article;
    } catch {
        return cached?.article || null;
    }
}

export async function onRequestGet(context) {
    const { env } = context;

    let rawPosts = DEFAULT_X_POSTS;
    if (env.X_POSTS_KV) {
        try {
            const stored = await env.X_POSTS_KV.get("posts");
            if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed) && parsed.length) {
                    rawPosts = parsed;
                }
            }
        } catch {
            // Fall back to defaults
        }
    }

    const entries = rawPosts
        .map(normalizeEntry)
        .filter(e => e && /^https:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/[A-Za-z0-9_]{1,15}\/status\/\d+/i.test(e.url))
        .slice(0, 6);

    let oembedCache = {};
    if (env.X_POSTS_KV) {
        try {
            const cachedStr = await env.X_POSTS_KV.get(X_OEMBED_CACHE_KEY);
            if (cachedStr) oembedCache = JSON.parse(cachedStr) || {};
        } catch {
            oembedCache = {};
        }
    }

    const cacheBefore = JSON.stringify(oembedCache);
    const [xPosts, featuredArticle] = await Promise.all([
        Promise.all(entries.slice(0, 4).map(entry => resolveXPost(entry, oembedCache))),
        getFeaturedSubstackArticle(env)
    ]);

    if (env.X_POSTS_KV && JSON.stringify(oembedCache) !== cacheBefore) {
        try {
            await env.X_POSTS_KV.put(X_OEMBED_CACHE_KEY, JSON.stringify(oembedCache));
        } catch {
            // Ignore KV write errors
        }
    }

    return new Response(JSON.stringify({ featuredArticle, xPosts }), {
        headers: {
            "Content-Type": "application/json; charset=UTF-8",
            "Cache-Control": "public, max-age=300"
        }
    });
}
