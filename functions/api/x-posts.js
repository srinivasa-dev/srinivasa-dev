function checkAuth(request, env) {
    const authHeader = request.headers.get("Authorization");
    return env.X_POSTS_SECRET && authHeader === `Bearer ${env.X_POSTS_SECRET}`;
}

export async function onRequestGet(context) {
    const { env } = context;
    try {
        const postsStr = await env.X_POSTS_KV.get("posts");
        let posts = [];
        if (postsStr) {
            posts = JSON.parse(postsStr);
        } else {
            posts = [
                "https://x.com/TheSyntaxSinner/status/2067444285226819907",
                "https://x.com/TheSyntaxSinner/status/2067236343080771893",
                "https://x.com/TheSyntaxSinner/status/2066491623048098037",
                "https://x.com/TheSyntaxSinner/status/2066183539574661256"
            ];
            await env.X_POSTS_KV.put("posts", JSON.stringify(posts));
        }
        return new Response(JSON.stringify(posts), {
            headers: {
                "Content-Type": "application/json",
                "Cache-Control": "public, max-age=60"
            }
        });
    } catch (e) {
        return new Response(JSON.stringify({ error: "KV not configured correctly", details: e.message }), { status: 500 });
    }
}

function normalizePostEntry(item) {
    if (typeof item === "string") {
        const url = item.trim();
        return url ? url : null;
    }
    if (item && typeof item === "object" && typeof item.url === "string") {
        const url = item.url.trim();
        if (!url) return null;
        const note = typeof item.note === "string" ? item.note.trim() : "";
        return note ? { url, note } : url;
    }
    return null;
}

function getEntryUrl(item) {
    return typeof item === "string" ? item : item?.url || "";
}

export async function onRequestPost(context) {
    const { request, env } = context;
    if (!checkAuth(request, env)) return new Response("Unauthorized", { status: 401 });

    try {
        const data = await request.json();
        const normalized = normalizePostEntry(data?.note ? { url: data.url, note: data.note } : data?.url);
        const url = getEntryUrl(normalized);
        if (!url || (!url.includes("x.com/") && !url.includes("twitter.com/"))) {
            return new Response("Invalid URL", { status: 400 });
        }

        const postsStr = await env.X_POSTS_KV.get("posts");
        let posts = postsStr ? JSON.parse(postsStr) : [];

        if (!posts.some(item => getEntryUrl(item) === url)) {
            posts.unshift(normalized);
            if (posts.length > 50) posts = posts.slice(0, 50);
            await env.X_POSTS_KV.put("posts", JSON.stringify(posts));
        }
        return new Response(JSON.stringify({ success: true, posts }), { status: 200 });
    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

export async function onRequestPut(context) {
    const { request, env } = context;
    if (!checkAuth(request, env)) return new Response("Unauthorized", { status: 401 });

    try {
        const data = await request.json();
        const newPosts = data.posts;
        if (!Array.isArray(newPosts)) {
            return new Response("Invalid data format. Expected an array of posts.", { status: 400 });
        }

        const cleanedPosts = newPosts.map(normalizePostEntry).filter(Boolean);
        await env.X_POSTS_KV.put("posts", JSON.stringify(cleanedPosts));
        return new Response(JSON.stringify({ success: true, posts: cleanedPosts }), { status: 200 });
    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}

export async function onRequestDelete(context) {
    const { request, env } = context;
    if (!checkAuth(request, env)) return new Response("Unauthorized", { status: 401 });

    try {
        const data = await request.json();
        const urlToRemove = data.url;
        
        const postsStr = await env.X_POSTS_KV.get("posts");
        let posts = postsStr ? JSON.parse(postsStr) : [];
        
        posts = posts.filter(item => getEntryUrl(item) !== urlToRemove);
        await env.X_POSTS_KV.put("posts", JSON.stringify(posts));
        
        return new Response(JSON.stringify({ success: true, posts }), { status: 200 });
    } catch (e) {
        return new Response(JSON.stringify({ error: e.message }), { status: 500 });
    }
}
