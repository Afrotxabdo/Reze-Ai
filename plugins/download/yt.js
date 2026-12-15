import ytdl from "@distube/ytdl-core";
import { exec } from "child_process";
import fs from "fs";
import path from "path";

const YT_REGEX = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;

async function fetchBuffer(url, timeoutMs = 60000) {
  if (!url) return null;
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
      },
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

async function searchYouTube(query, limit = 5) {
  // 1) البحث عبر emam-api (نفس المصدر في yt-button.js)
  try {
    const res = await fetch(
      `https://emam-api.web.id/home/sections/Search/api/YouTube/search?q=${encodeURIComponent(query)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (res.ok) {
      const data = await res.json();
      const list = Array.isArray(data?.data) ? data.data : [];
      const mapped = list
        .filter((item) => item?.url && item?.title)
        .slice(0, limit)
        .map((item) => ({
          url: item.url,
          title: item.title,
          channel: item.author?.name || item.channel || "YouTube",
          duration: item.timestamp || item.duration || "غير معروف",
          views: item.views ? `${Number(item.views).toLocaleString()} مشاهدة` : "",
          thumbnail: item.image || item.thumbnail || "",
        }));
      if (mapped.length) return mapped;
    }
  } catch (err) {
    console.warn("[yt.js] emam-api search failed:", err?.message || err);
  }

  // 2) البحث عبر Scrapy.ytsearch في meowsab (استيراد ديناميكي آمن)
  try {
    const meowsab = await import("meowsab");
    const Scrapy = meowsab?.Scrapy;
    if (typeof Scrapy?.ytsearch === "function") {
      const results = await Scrapy.ytsearch(query);
      const rawList = Array.isArray(results)
        ? results
        : results?.data || results?.videos || [];
      const mapped = rawList
        .filter((r) => r?.url || r?.videoId)
        .slice(0, limit)
        .map((r) => ({
          url: r.url || `https://www.youtube.com/watch?v=${r.videoId}`,
          title: r.title || query,
          channel: r.author?.name || r.channel || "YouTube",
          duration: r.timestamp || r.duration || "غير معروف",
          views: r.views ? `${Number(r.views).toLocaleString()} مشاهدة` : "",
          thumbnail: r.thumbnail || r.image || "",
        }));
      if (mapped.length) return mapped;
    }
  } catch (err) {
    console.warn("[yt.js] Scrapy.ytsearch failed:", err?.message || err);
  }

  // 3) البحث المباشر عبر YouTube HTML كبديل أخير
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
              url: `https://www.youtube.com/watch?v=${v.videoId}`,
              title: v.title?.runs?.map((r) => r.text).join("") || "YouTube Video",
              channel: v.ownerText?.runs?.[0]?.text || "YouTube",
              duration: v.lengthText?.simpleText || "غير معروف",
              views: v.shortViewCountText?.simpleText || "",
              thumbnail:
                thumbs[thumbs.length - 1]?.url ||
                `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
            });
            if (videos.length >= limit) return videos;
          }
        }
      }
    }
  } catch (err) {
    console.warn("[yt.js] HTML search failed:", err?.message || err);
  }

  return [];
}

function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

async function downloadWithYtdl(url, isMp3) {
  const info = await ytdl.getInfo(url, {
    playerClients: ["IOS", "ANDROID", "TV"],
  });
  const title = info?.videoDetails?.title || "YouTube";
  const channel = info?.videoDetails?.author?.name || "YouTube";
  const thumbs = info?.videoDetails?.thumbnails || [];
  const thumbnail = thumbs[thumbs.length - 1]?.url || "";
  const options = isMp3
    ? { filter: "audioonly", quality: "highestaudio" }
    : { filter: (f) => f.hasVideo && f.hasAudio, quality: "highest" };
  const stream = ytdl.downloadFromInfo(info, options);
  const buffer = await streamToBuffer(stream);
  return { buffer, title, channel, thumbnail };
}

async function downloadWithYtDlp(url, isMp3) {
  const tmpDir = path.join(process.cwd(), "tmp");
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  const ext = isMp3 ? "mp3" : "mp4";
  const outFile = path.join(tmpDir, `yt_${Date.now()}.${ext}`);
  const cmd = isMp3
    ? `yt-dlp -x --audio-format mp3 -o "${outFile}" "${url}"`
    : `yt-dlp -f "best[ext=mp4]/best" -o "${outFile}" "${url}"`;

  try {
    await new Promise((resolve, reject) => {
      exec(cmd, { timeout: 120000 }, (err) => (err ? reject(err) : resolve()));
    });
    if (fs.existsSync(outFile)) {
      return fs.readFileSync(outFile);
    }
  } finally {
    try {
      if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
    } catch {}
  }
  return null;
}

const handler = async (m, { conn, text, command, cli }) => {
  const query = (text || "").trim();

  if (!query) {
    try { await m.react("❌"); } catch {}
    return m.reply("💙 ~ اكتب اسم الفيديو أو الأغنية أو ابعت رابط يوتيوب ~ ❤️");
  }

  try { await m.react("🔍"); } catch {}

  const cmdLower = command.toLowerCase();
  const isMp3 = ["ytmp3", "صوت", "mp3", "يوت_اغنيه"].includes(cmdLower);
  const isMp4 = ["ytmp4", "mp4", "يوتيوب"].includes(cmdLower);

  // مسار التحميل المباشر (ytmp3 / ytmp4 / يوت_اغنيه / يوتيوب)
  if (isMp3 || isMp4) {
    let targetUrl = query;
    let videoTitle = "YouTube";
    let videoChannel = "YouTube";
    let videoThumb = "";

    if (!YT_REGEX.test(query)) {
      const results = await searchYouTube(query, 1);
      if (!results.length) {
        try { await m.react("❌"); } catch {}
        return m.reply("🪻: ملقتش نتائج على يوتيوب للبحث ده");
      }
      targetUrl = results[0].url;
      videoTitle = results[0].title;
      videoChannel = results[0].channel;
      videoThumb = results[0].thumbnail;
    } else {
      const idMatch = query.match(YT_REGEX);
      if (idMatch?.[1]) {
        videoThumb = `https://i.ytimg.com/vi/${idMatch[1]}/hqdefault.jpg`;
      }
    }

    try { await m.react("⏳"); } catch {}

    let mediaBuffer = null;
    let directUrl = null;

    // 1) Scrapy من meowsab
    try {
      const meowsab = await import("meowsab");
      const Scrapy = meowsab?.Scrapy;
      if (Scrapy) {
        const res = await (isMp3 ? Scrapy.ytmp3(targetUrl) : Scrapy.ytmp4(targetUrl));
        if (res?.downloadUrl) {
          videoTitle = res.title || videoTitle;
          videoChannel = res.channel || videoChannel;
          videoThumb = res.thumbnail || videoThumb;
          const buf = await fetchBuffer(res.downloadUrl, 120000);
          if (buf && buf.length > 1024) {
            mediaBuffer = buf;
          } else {
            directUrl = res.downloadUrl;
          }
        }
      }
    } catch (err) {
      console.warn("[yt.js] Scrapy download failed:", err?.message || err);
    }

    // 2) @distube/ytdl-core
    if (!mediaBuffer && !directUrl) {
      try {
        const res = await downloadWithYtdl(targetUrl, isMp3);
        if (res?.buffer && res.buffer.length > 1024) {
          mediaBuffer = res.buffer;
          videoTitle = res.title || videoTitle;
          videoChannel = res.channel || videoChannel;
          videoThumb = res.thumbnail || videoThumb;
        }
      } catch (err) {
        console.warn("[yt.js] ytdl-core failed:", err?.message || err);
      }
    }

    // 3) yt-dlp المحلي
    if (!mediaBuffer && !directUrl) {
      try {
        const buf = await downloadWithYtDlp(targetUrl, isMp3);
        if (buf && buf.length > 1024) {
          mediaBuffer = buf;
        }
      } catch (err) {
        console.warn("[yt.js] yt-dlp failed:", err?.message || err);
      }
    }

    if (!mediaBuffer && !directUrl) {
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: فشل تحميل الملف من يوتيوب، جرب رابط أو اسم تاني");
    }

    try {
      const typeLabel = isMp3 ? "اغـانـي" : "فيـديـوز";
      const infoText =
        `*🐞 YouTube | يـوتـيـوب ${typeLabel} 🐞*\n\n` +
        `*❲ 📽️ ❳ الـعـنـوان:* ${videoTitle}\n` +
        `*❲ 📢 ❳ الـقـنـاة:* ${videoChannel}\n\n` +
        `> _*جارٍ الإرسال...*_`;

      const infoPayload = { text: infoText };
      if (videoThumb) {
        infoPayload.contextInfo = {
          externalAdReply: {
            title: videoTitle,
            body: "بواسطة: 𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊",
            thumbnailUrl: videoThumb,
            mediaType: 1,
            renderLargerThumbnail: true,
          },
        };
      }
      await conn.sendMessage(m.chat, infoPayload);

      const mediaPayload = mediaBuffer ? mediaBuffer : { url: directUrl };
      if (isMp3) {
        await conn.sendMessage(
          m.chat,
          {
            audio: mediaPayload,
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
            video: mediaPayload,
            caption: `*تم التحميل بنجاح: ${videoTitle}*`,
            mimetype: "video/mp4",
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
      }

      try { await m.react("🪻"); } catch {}
      return;
    } catch (e) {
      console.error("[yt.js] send error:", e);
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: حصل خطأ أثناء إرسال الملف من يوتيوب");
    }
  }

  // مسار البحث والعرض بالأزرار (شغل / اغنيه / فيديو / play)
  try {
    let results = [];
    if (YT_REGEX.test(query)) {
      const idMatch = query.match(YT_REGEX);
      const videoId = idMatch[1];
      let title = "YouTube Video";
      let channel = "YouTube";
      let duration = "غير معروف";
      try {
        const info = await ytdl.getBasicInfo(query);
        const d = info?.videoDetails;
        if (d) {
          title = d.title || title;
          channel = d.author?.name || channel;
          const sec = parseInt(d.lengthSeconds || "0", 10);
          if (sec > 0) {
            duration = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
          }
        }
      } catch {}
      results = [
        {
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title,
          channel,
          duration,
          views: "",
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        },
      ];
    } else {
      results = await searchYouTube(query, 5);
    }

    if (!results.length) {
      try { await m.react("❌"); } catch {}
      return m.reply("❌ تعذر العثور على نتائج حالياً، قد يكون سيرفر البحث متوقفاً. حاول مرة أخرى لاحقاً.");
    }

    const top = results[0];
    const bodyText =
      `*⪩ يـوتـيـوب ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ 🎵 ⦒ ⦂ العنوان ↜ ⟦ ${top.title} ⟧\n` +
      `⦑ 👤 ⦒ ⦂ القناة ↜ ⟦ ${top.channel} ⟧\n` +
      `⦑ ⏱️ ⦒ ⦂ المدة ↜ ⟦ ${top.duration} ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `_↳ اختار من الأزرار تحت لتحميل الصوت أو الفيديو_`;

    const sections = [
      {
        title: "📥 خيارات التحميل السريع",
        rows: [
          {
            title: "🎼 ╎ تـحـمـيـل صـوت (MP3)",
            description: top.title.slice(0, 60),
            id: `ytmp3 ${top.url}`,
          },
          {
            title: "🎬 ╎ تـحـمـيـل فـيـديـو (MP4)",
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

    const buttonV3Payload = {
      text: bodyText,
      footer: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
      buttons: [
        {
          name: "quick_reply",
          params: {
            display_text: "🎼 ╎ تـحـمـيـل صـوت",
            id: `ytmp3 ${top.url}`,
          },
        },
        {
          name: "quick_reply",
          params: {
            display_text: "🎬 ╎ تـحـمـيـل فـيـديـو",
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
      mentions: [m.sender],
      contextInfo: cli?.config?.info?.channel,
    };

    const thumbBuf = await fetchBuffer(top.thumbnail, 8000);
    let sent = false;

    if (typeof conn.buttonV3 === "function") {
      if (thumbBuf) {
        try {
          await conn.buttonV3(m.chat, { ...buttonV3Payload, image: thumbBuf }, { quoted: m });
          sent = true;
        } catch (err) {
          console.warn("[yt.js] buttonV3 with image failed:", err?.message || err);
        }
      }
      if (!sent) {
        try {
          await conn.buttonV3(m.chat, buttonV3Payload, { quoted: m });
          sent = true;
        } catch (err) {
          console.warn("[yt.js] buttonV3 without image failed:", err?.message || err);
        }
      }
    }

    if (!sent && typeof conn.sendButton === "function") {
      try {
        await conn.sendButton(
          m.chat,
          {
            imageUrl: top.thumbnail,
            bodyText: `${top.title} ╎ ${top.duration}`,
            footerText: "🕸️ 𝐃𝐨𝐰𝐧𝐥𝐨𝐚𝐝 ~ 𝐘𝐨𝐮𝐓𝐮𝐛𝐞 🕸️",
            buttons: [
              {
                name: "quick_reply",
                params: {
                  display_text: "🎼 ╎ تـحـمـيـل صـوت",
                  id: `ytmp3 ${top.url}`,
                },
              },
              {
                name: "quick_reply",
                params: {
                  display_text: "🎬 ╎ تـحـمـيـل فـيـديـو",
                  id: `ytmp4 ${top.url}`,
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
              canonical_url: top.url,
            },
          },
          m
        );
        sent = true;
      } catch (err) {
        console.warn("[yt.js] sendButton failed:", err?.message || err);
      }
    }

    if (!sent) {
      await conn.sendMessage(
        m.chat,
        {
          text: `${bodyText}\n\n🔗 ${top.url}\n\nلتحميل الصوت اكتب: ytmp3 ${top.url}\nلتحميل الفيديو اكتب: ytmp4 ${top.url}`,
          contextInfo: cli?.config?.info?.channel,
        },
        { quoted: m }
      );
    }

    try { await m.react("🪻"); } catch {}
  } catch (err) {
    console.error("[yt.js] search error:", err);
    try { await m.react("❌"); } catch {}
    return m.reply("❌ حدث خطأ أثناء البحث في يوتيوب، يرجى المحاولة لاحقاً.");
  }
};

handler.usage = ["شغل", "اغنيه", "فيديو", "ytmp3", "ytmp4"];
handler.category = "downloads";
handler.command = ["شغل", "اغنيه", "اغنية", "فيديو", "video", "play", "يوتيوب", "يوت_اغنيه", "yt", "ytmp3", "ytmp4", "صوت"];

export default handler;
