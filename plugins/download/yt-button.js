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

async function searchYouTube(query) {
  try {
    const meowsab = await import("meowsab");
    const Scrapy = meowsab?.Scrapy;
    if (typeof Scrapy?.ytsearch === "function") {
      const results = await Scrapy.ytsearch(query);
      const first = Array.isArray(results) ? results[0] : results?.data?.[0] || results?.videos?.[0];
      if (first?.url || first?.videoId) {
        return {
          title: first.title || query,
          image: first.thumbnail || first.image || "",
          timestamp: first.timestamp || first.duration || "",
          url: first.url || `https://www.youtube.com/watch?v=${first.videoId}`,
        };
      }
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
        for (const section of contents) {
          const items = section?.itemSectionRenderer?.contents || [];
          for (const item of items) {
            const v = item?.videoRenderer;
            if (!v?.videoId) continue;
            const thumbs = v.thumbnail?.thumbnails || [];
            return {
              title: v.title?.runs?.map((r) => r.text).join("") || query,
              image:
                thumbs[thumbs.length - 1]?.url ||
                `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
              timestamp: v.lengthText?.simpleText || "",
              url: `https://www.youtube.com/watch?v=${v.videoId}`,
            };
          }
        }
      }
    }
  } catch (err) {
    console.warn("[yt-button.js] search failed:", err?.message || err);
  }

  return null;
}

const handler = async (m, { conn, text, cli }) => {
  if (!text?.trim()) {
    return m.reply("💙 ~ اكتب نص الفيديو او الاغنيه ~ ❤️");
  }

  try {
    const result = await searchYouTube(text.trim());

    if (!result || !result.url) {
      return m.reply("❌ تعذر العثور على نتائج حالياً، حاول مرة أخرى لاحقاً.");
    }

    const { title, image, timestamp: time, url } = result;
    const bodyText = time ? `${title} ╎ ${time}` : title;

    const buttons = [
      {
        name: "quick_reply",
        params: {
          display_text: "🎼 ╎ تـحـمـيـل صـوت",
          id: `يوت_اغنيه ${url}`,
        },
      },
      {
        name: "quick_reply",
        params: {
          display_text: "🎬 ╎ تـحـمـيـل فـيـديـو",
          id: `يوتيوب ${url}`,
        },
      },
    ];

    let sent = false;
    if (typeof conn.buttonV3 === "function") {
      const thumbBuf = await fetchBuffer(image);
      const payload = {
        text: bodyText,
        footer: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
        buttons,
        mentions: [m.sender],
        contextInfo: cli?.config?.info?.channel,
      };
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

    if (!sent && typeof conn.sendButton === "function") {
      await conn.sendButton(
        m.chat,
        {
          imageUrl: image,
          bodyText,
          footerText: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
          buttons,
          mentions: [m.sender],
          newsletter: {
            name: "𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊 🇪🇬 ~ 𝐂𝐡𝐚𝐧𝐧𝐞𝐥 🕷️",
            jid: "120363291329944922@newsletter",
          },
          interactiveConfig: {
            buttons_limits: 10,
            list_title: "",
            button_title: "",
            canonical_url: url,
          },
        },
        m
      );
      sent = true;
    }

    if (!sent) {
      await conn.sendMessage(
        m.chat,
        { text: `${bodyText}\n\n🔗 ${url}\n\nصوت: يوت_اغنيه ${url}\nفيديو: يوتيوب ${url}` },
        { quoted: m }
      );
    }
  } catch (err) {
    console.error("[yt-button error]:", err);
    return m.reply("❌ حدث خطأ أثناء البحث في يوتيوب، يرجى المحاولة لاحقاً.");
  }
};

handler.usage = ["فيديو", "اغنيه", "شغل"];
handler.category = "downloads";
handler.command = ["اغنيه", "فيديو", "اغنية", "شغل", "video"];

export default handler;
