async function fetchBuffer(url, timeoutMs = 8000) {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

async function searchYouTube(query, limit = 5) {
  try {
    const meowsab = await import("meowsab");
    const Scrapy = meowsab?.Scrapy;
    if (typeof Scrapy?.ytsearch === "function") {
      const results = await Scrapy.ytsearch(query);
      const rawList = Array.isArray(results) ? results : results?.data || results?.videos || [];
      const mapped = rawList
        .filter((r) => r?.url || r?.videoId)
        .slice(0, limit)
        .map((r) => ({
          title: r.title || query,
          image: r.thumbnail || r.image || "",
          timestamp: r.timestamp || r.duration || "",
          channel: r.author?.name || r.channel || "YouTube",
          url: r.url || `https://www.youtube.com/watch?v=${r.videoId}`,
        }));
      if (mapped.length) return mapped;
    }
  } catch {}

  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
          "Accept-Language": "ar,en;q=0.9",
        },
        signal: AbortSignal.timeout(12000),
      }
    );
    if (res.ok) {
      const html = await res.text();
      const match =
        html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
        html.match(/window\["ytInitialData"\] = (\{.*?\});/s);
      if (match) {
        const data = JSON.parse(match[1]);
        const contents =
          data?.contents?.twoColumnSearchResultsRenderer?.primaryContents
            ?.sectionListRenderer?.contents || [];
        const videos = [];
        for (const section of contents) {
          const items = section?.itemSectionRenderer?.contents || [];
          for (const item of items) {
            const v = item?.videoRenderer;
            if (!v?.videoId) continue;
            const thumbs = v.thumbnail?.thumbnails || [];
            videos.push({
              title: v.title?.runs?.map((r) => r.text).join("") || query,
              image:
                thumbs[thumbs.length - 1]?.url ||
                `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
              timestamp: v.lengthText?.simpleText || "",
              channel: v.ownerText?.runs?.[0]?.text || "YouTube",
              url: `https://www.youtube.com/watch?v=${v.videoId}`,
            });
            if (videos.length >= limit) return videos;
          }
        }
      }
    }
  } catch (err) {
    console.warn("[yt-button.js] search failed:", err?.message || err);
  }

  return [];
}

const handler = async (m, { conn, text, cli }) => {
  if (!text?.trim()) {
    try { await m.react("❌"); } catch {}
    return m.reply("💙 ~ اكتب نص الفيديو او الاغنيه ~ ❤️");
  }

  try { await m.react("🔍"); } catch {}

  try {
    const results = await searchYouTube(text.trim(), 5);

    if (!results.length || !results[0]?.url) {
      try { await m.react("❌"); } catch {}
      return m.reply("❌ تعذر العثور على نتائج حالياً، حاول مرة أخرى لاحقاً.");
    }

    const top = results[0];
    const bodyText =
      `*⪩ يـوتـيـوب ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ 🎵 ⦒ ⦂ العنوان ↜ ⟦ ${top.title} ⟧\n` +
      `⦑ 👤 ⦒ ⦂ القناة ↜ ⟦ ${top.channel} ⟧\n` +
      `⦑ ⏱️ ⦒ ⦂ المدة ↜ ⟦ ${top.timestamp || "غير معروف"} ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `_↳ اختار من الأزرار تحت لتحميل الصوت أو الفيديو_`;

    const sections = [
      {
        title: "📥 خيارات التحميل السريع",
        rows: [
          {
            title: "🎼 ╎ تـحـمـيـل صـوت (MP3)",
            description: top.title.slice(0, 60),
            id: `يوت_اغنيه ${top.url}`,
          },
          {
            title: "🎬 ╎ تـحـمـيـل فـيـديـو (MP4)",
            description: top.title.slice(0, 60),
            id: `يوتيوب ${top.url}`,
          },
        ],
      },
    ];

    if (results.length > 1) {
      sections.push({
        title: "🔎 نتائج أخرى من البحث",
        rows: results.slice(1).map((r, idx) => ({
          title: `${idx + 2}. ${r.title.slice(0, 45)}`,
          description: `${r.channel} • ${r.timestamp || ""}`,
          id: `يوت_اغنيه ${r.url}`,
        })),
      });
    }

    const payload = {
      text: bodyText,
      footer: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
      buttons: [
        {
          name: "quick_reply",
          params: {
            display_text: "🎼 ╎ تـحـمـيـل صـوت",
            id: `يوت_اغنيه ${top.url}`,
          },
        },
        {
          name: "quick_reply",
          params: {
            display_text: "🎬 ╎ تـحـمـيـل فـيـديـو",
            id: `يوتيوب ${top.url}`,
          },
        },
        {
          name: "single_select",
          params: {
            title: "الخيارات والنتائج",
            sections,
          },
        },
        {
          name: "cta_url",
          params: {
            display_text: "📺 فتح في يوتيوب",
            url: top.url,
            merchant_url: top.url,
          },
        },
      ],
      mentions: [m.sender],
      contextInfo: cli?.config?.info?.channel,
    };

    let sent = false;
    if (typeof conn.buttonV3 === "function") {
      const thumbBuf = await fetchBuffer(top.image);
      if (thumbBuf) {
        try {
          await conn.buttonV3(m.chat, { ...payload, image: thumbBuf }, { quoted: m });
          sent = true;
        } catch {}
      }
      if (!sent) {
        try {
          await conn.buttonV3(m.chat, payload, { quoted: m });
          sent = true;
        } catch {}
      }
    }

    if (!sent) {
      await conn.sendMessage(
        m.chat,
        {
          text: `${bodyText}\n\n🔗 ${top.url}\n\nصوت: يوت_اغنيه ${top.url}\nفيديو: يوتيوب ${top.url}`,
          contextInfo: cli?.config?.info?.channel,
        },
        { quoted: m }
      );
    }

    try { await m.react("🪻"); } catch {}
  } catch (err) {
    console.error("[yt-button error]:", err);
    try { await m.react("❌"); } catch {}
    return m.reply("❌ حدث خطأ أثناء البحث في يوتيوب، يرجى المحاولة لاحقاً.");
  }
};

handler.usage = ["فيديو", "اغنيه", "شغل"];
handler.category = "downloads";
handler.command = ["اغنيه", "فيديو", "اغنية", "شغل", "video"];

export default handler;
