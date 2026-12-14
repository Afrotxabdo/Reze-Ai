import ytdl from "@distube/ytdl-core";

const YT_REGEX = /(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;

async function fetchBuffer(url, timeoutMs = 20000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

async function searchYouTube(query, limit = 5) {
  const res = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
        "Accept-Language": "ar,en;q=0.9",
      },
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!res.ok) return [];
  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
                html.match(/window\["ytInitialData"\] = (\{.*?\});/s);
  if (!match) return [];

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
      const title = v.title?.runs?.map((r) => r.text).join("") || "YouTube Video";
      const channel = v.ownerText?.runs?.[0]?.text || "YouTube";
      const duration = v.lengthText?.simpleText || "غير معروف";
      const views = v.shortViewCountText?.simpleText || v.viewCountText?.simpleText || "";
      const thumbs = v.thumbnail?.thumbnails || [];
      const thumbnail = thumbs[thumbs.length - 1]?.url || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
      videos.push({
        videoId: v.videoId,
        url: `https://www.youtube.com/watch?v=${v.videoId}`,
        title,
        channel,
        duration,
        views,
        thumbnail,
      });
      if (videos.length >= limit) return videos;
    }
  }
  return videos;
}

function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

async function downloadWithUnion(url, type) {
  try {
    const union = await (await import("meowsab")).Api.name("union-v");
    const endpoints =
      type === "audio"
        ? ["/download/ytmp3", "/downloader/ytmp3", "/download/youtube"]
        : ["/download/ytmp4", "/downloader/ytmp4", "/download/youtube"];
    for (const ep of endpoints) {
      try {
        const data = await union.url(ep, { url });
        const mediaUrl = data?.url || data?.download || data?.downloads?.[0]?.url;
        if (mediaUrl) {
          const buf = await fetchBuffer(mediaUrl, 120000);
          if (buf && buf.length > 1024) return { buffer: buf, title: data?.title };
        }
      } catch {}
    }
  } catch {}
  return null;
}

const handler = async (m, { conn, text, command, cli }) => {
  const query = (text || "").trim();

  if (!query) {
    try { await m.react("❌"); } catch {}
    return m.reply(
      `🪻: اكتب اسم الأغنية أو الفيديو أو ابعت رابط يوتيوب\nمثال: ${command} عمرو دياب تملي معاك`
    );
  }

  try { await m.react("🔍"); } catch {}

  const isMp3 = ["ytmp3", "صوت", "اغنية", "mp3"].includes(command.toLowerCase());
  const isMp4 = ["ytmp4", "فيديو", "mp4"].includes(command.toLowerCase());

  if (isMp3 || isMp4) {
    let targetUrl = query;
    let videoTitle = "YouTube";

    if (!YT_REGEX.test(query)) {
      const results = await searchYouTube(query, 1);
      if (!results.length) {
        try { await m.react("❌"); } catch {}
        return m.reply("🪻: ملقتش نتائج على يوتيوب");
      }
      targetUrl = results[0].url;
      videoTitle = results[0].title;
    }

    try { await m.react("⏳"); } catch {}

    try {
      let info;
      try {
        info = await ytdl.getInfo(targetUrl);
        videoTitle = info?.videoDetails?.title || videoTitle;
      } catch {}

      let mediaBuffer = null;

      try {
        const options = isMp3
          ? { filter: "audioonly", quality: "highestaudio" }
          : { filter: (f) => f.hasVideo && f.hasAudio, quality: "highest" };
        const stream = ytdl(targetUrl, options);
        mediaBuffer = await streamToBuffer(stream);
      } catch (err) {
        console.warn("[yt.js] ytdl-core failed, trying union fallback:", err?.message || err);
        const fallback = await downloadWithUnion(targetUrl, isMp3 ? "audio" : "video");
        if (fallback) {
          mediaBuffer = fallback.buffer;
          videoTitle = fallback.title || videoTitle;
        }
      }

      if (!mediaBuffer || mediaBuffer.length < 1024) {
        try { await m.react("❌"); } catch {}
        return m.reply("🪻: فشل تحميل الملف من يوتيوب، جرب رابط أو اسم تاني");
      }

      if (isMp3) {
        await conn.sendMessage(
          m.chat,
          {
            audio: mediaBuffer,
            mimetype: "audio/mpeg",
            fileName: `${videoTitle.slice(0, 60)}.mp3`,
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
      } else {
        await conn.sendMessage(
          m.chat,
          {
            video: mediaBuffer,
            caption: `🪻: *${videoTitle}*\n> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`,
            mimetype: "video/mp4",
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
      }

      try { await m.react("🪻"); } catch {}
      return;
    } catch (e) {
      console.error("[yt.js] download error:", e);
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: حصل خطأ أثناء التحميل من يوتيوب");
    }
  }

  // أمر شغل / play / يوتيوب: عرض النتيجة بالأزرار التفاعلية
  try {
    let results = [];
    if (YT_REGEX.test(query)) {
      const idMatch = query.match(YT_REGEX);
      const videoId = idMatch[1];
      let title = "YouTube Video";
      let channel = "YouTube";
      let duration = "غير معروف";
      let views = "";
      try {
        const info = await ytdl.getBasicInfo(query);
        const d = info?.videoDetails;
        if (d) {
          title = d.title || title;
          channel = d.author?.name || channel;
          const sec = parseInt(d.lengthSeconds || "0", 10);
          if (sec > 0) {
            const mnts = Math.floor(sec / 60);
            const secs = String(sec % 60).padStart(2, "0");
            duration = `${mnts}:${secs}`;
          }
          views = d.viewCount ? `${Number(d.viewCount).toLocaleString()} مشاهدة` : "";
        }
      } catch {}
      results = [
        {
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title,
          channel,
          duration,
          views,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        },
      ];
    } else {
      results = await searchYouTube(query, 5);
    }

    if (!results.length) {
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: ملقتش نتائج على يوتيوب للبحث ده");
    }

    const top = results[0];
    const cardText =
      `*⪩ يـوتـيـوب ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ 🎵 ⦒ ⦂ العنوان ↜ ⟦ ${top.title} ⟧\n` +
      `⦑ 👤 ⦒ ⦂ القناة ↜ ⟦ ${top.channel} ⟧\n` +
      `⦑ ⏱️ ⦒ ⦂ المدة ↜ ⟦ ${top.duration} ⟧\n` +
      (top.views ? `⦑ 👁️ ⦒ ⦂ المشاهدات ↜ ⟦ ${top.views} ⟧\n` : "") +
      `\n── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `_↳ اختار من الأزرار تحت لتحميل الصوت أو الفيديو_`;

    const sections = [
      {
        title: "📥 خيارات التحميل السريع",
        rows: [
          {
            title: "🎵 تحميل صوت (MP3)",
            description: top.title.slice(0, 60),
            id: `ytmp3 ${top.url}`,
          },
          {
            title: "🎬 تحميل فيديو (MP4)",
            description: top.title.slice(0, 60),
            id: `ytmp4 ${top.url}`,
          },
        ],
      },
    ];

    if (results.length > 1) {
      sections.push({
        title: "🔎 نتائج أخرى من البحث",
        rows: results.slice(1).map((r, idx) => ({
          title: `${idx + 2}. ${r.title.slice(0, 45)}`,
          description: `${r.channel} • ${r.duration}`,
          id: `شغل ${r.url}`,
        })),
      });
    }

    const buttonPayload = {
      text: cardText,
      footer: "reze ⇆ 𝐛𝐲 : AFROTO",
      buttons: [
        {
          name: "quick_reply",
          params: {
            display_text: "🎵 تحميل صوت MP3",
            id: `ytmp3 ${top.url}`,
          },
        },
        {
          name: "quick_reply",
          params: {
            display_text: "🎬 تحميل فيديو MP4",
            id: `ytmp4 ${top.url}`,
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
      contextInfo: cli?.config?.info?.channel,
    };

    const thumbBuf = await fetchBuffer(top.thumbnail, 8000);
    let sent = false;

    if (thumbBuf) {
      try {
        await conn.buttonV3(m.chat, { ...buttonPayload, image: thumbBuf }, { quoted: m });
        sent = true;
      } catch (err) {
        console.warn("[yt.js] buttonV3 with image failed:", err?.message || err);
      }
    }

    if (!sent) {
      try {
        await conn.buttonV3(m.chat, buttonPayload, { quoted: m });
        sent = true;
      } catch (err) {
        console.warn("[yt.js] buttonV3 without image failed:", err?.message || err);
      }
    }

    if (!sent) {
      await conn.sendMessage(
        m.chat,
        {
          text: `${cardText}\n\n🔗 ${top.url}\n\nلتحميل الصوت اكتب: ytmp3 ${top.url}\nلتحميل الفيديو اكتب: ytmp4 ${top.url}`,
          contextInfo: cli?.config?.info?.channel,
        },
        { quoted: m }
      );
    }

    try { await m.react("🪻"); } catch {}
  } catch (e) {
    console.error("[yt.js] search error:", e);
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: حصل خطأ أثناء البحث في يوتيوب");
  }
};

handler.usage = ["شغل", "ytmp3", "ytmp4"];
handler.command = ["شغل", "play", "يوتيوب", "yt", "ytmp3", "ytmp4", "اغنية", "فيديو", "صوت"];
handler.category = "downloads";
export default handler;
