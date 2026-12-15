import { Scrapy } from "meowsab";

async function searchYouTube(query) {
  // 1) المحاولة الأساسية عبر API الخارجي
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const url = `https://emam-api.web.id/home/sections/Search/api/YouTube/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      const first = data?.data?.[0];
      if (first?.url && first?.title) {
        return {
          title: first.title,
          image: first.image || first.thumbnail || "",
          timestamp: first.timestamp || first.duration || "",
          url: first.url,
        };
      }
    }
  } catch (_) {
    // ننتقل للبديل الاحتياطي إذا فشل الـ API الخارجي
  }

  // 2) بديل احتياطي عبر meowsab إذا كانت الدالة متوفرة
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

  return null;
}

const handler = async (m, { conn, text }) => {
  if (!text?.trim()) {
    return m.reply("💙 ~ اكتب نص الفيديو او الاغنيه ~ ❤️");
  }

  try {
    const result = await searchYouTube(text.trim());

    if (!result || !result.url) {
      return m.reply("❌ تعذر العثور على نتائج حالياً، قد يكون سيرفر البحث متوقفاً. حاول مرة أخرى لاحقاً.");
    }

    const { title, image, timestamp: time, url } = result;
    const bodyText = time ? `${title} ╎ ${time}` : title;

    await conn.sendButton(
      m.chat,
      {
        imageUrl: image,
        bodyText,
        footerText: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
        buttons: [
          {
            name: "quick_reply",
            params: {
              display_text: "🎼 ╎ تـحـمـيـل صـوت",
              id: `.يوت_اغنيه ${url}`,
            },
          },
          {
            name: "quick_reply",
            params: {
              display_text: "🎬 ╎ تـحـمـيـل فـيـديـو",
              id: `.يوتيوب ${url}`,
            },
          },
        ],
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
  } catch (err) {
    console.error("[yt-button error]:", err);
    return m.reply("❌ حدث خطأ أثناء البحث في يوتيوب، يرجى المحاولة لاحقاً.");
  }
};

handler.usage = ["فيديو", "اغنيه", "شغل"];
handler.category = "downloads";
handler.command = ["اغنيه", "فيديو", "اغنية", "شغل", "video"];

export default handler;
