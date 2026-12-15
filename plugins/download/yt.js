import ytdl from "@distube/ytdl-core";
import { exec } from "child_process";
import fs from "fs";
import path from "path";

const YT_REGEX = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;

async function fetchBuffer(url, timeoutMs = 60000) {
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
  const match =
    html.match(/var ytInitialData = (\{.*?\});<\/script>/s) ||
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
      const thumbnail =
        thumbs[thumbs.length - 1]?.url ||
        `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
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

async function downloadWithYtdl(url, isMp3) {
  const info = await ytdl.getInfo(url, {
    playerClients: ["IOS", "ANDROID", "TV"],
  });
  const title = info?.videoDetails?.title || "YouTube";
  const options = isMp3
    ? { filter: "audioonly", quality: "highestaudio" }
    : { filter: (f) => f.hasVideo && f.hasAudio, quality: "highest" };
  const stream = ytdl.downloadFromInfo(info, options);
  const buffer = await streamToBuffer(stream);
  return { buffer, title };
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
    return m.reply(
      `🪻: اكتب اسم الأغنية أو الفيديو أو ابعت رابط يوتيوب\nمثال: ${command} عمرو دياب تملي معاك`
    );
  }

  try { await m.react("🔍"); } catch {}

  const isMp3 = ["ytmp3", "صوت", "اغنية", "mp3", "يوت_اغنيه"].includes(command.toLowerCase());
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

    let mediaBuffer = null;
    let directUrl = null;

   // المحاولة 1: meowsab (Scrapy أو Api) بشكل ديناميكي آمن
    try {
      const meowsab = await import("meowsab");
      if (meowsab?.Scrapy) {
        const res = await (isMp3 ? meowsab.Scrapy.ytmp3(targetUrl) : meowsab.Scrapy.ytmp4(targetUrl));
        if (res?.downloadUrl) {
          videoTitle = res.title || videoTitle;
          const buf = await fetchBuffer(res.downloadUrl, 120000);
          if (buf && buf.length > 1024) {
            mediaBuffer = buf;
          } else {
            directUrl = res.downloadUrl;
          }
        }
      } else if (meowsab?.Api) {
        const union = await meowsab.Api.name("union-v");
        const ep = isMp3 ? "/download/ytmp3" : "/download/ytmp4";
        const data = await union.url(ep, { url: targetUrl });
        const dl = data?.url || data?.downloadUrl || data?.download;
        if (dl) {
          videoTitle = data?.title || videoTitle;
          const buf = await fetchBuffer(dl, 120000);
          if (buf && buf.length > 1024) {
            mediaBuffer = buf;
          } else {
            directUrl = dl;
          }
        }
      }
    } catch (err) {
      console.warn("[yt.js] meowsab failed:", err?.message || err);
    }

    // المحاولة 2: @distube/ytdl-core مع IOS/ANDROID clients
    if (!mediaBuffer && !directUrl) {
      try {
        const res = await downloadWithYtdl(targetUrl, isMp3);
        if (res?.buffer && res.buffer.length > 1024) {
          mediaBuffer = res.buffer;
          videoTitle = res.title || videoTitle;
        }
      } catch (err) {
        console.warn("[yt.js] ytdl-core failed:", err?.message || err);
      }
    }

    // المحاولة 3: yt-dlp المحلي إذا كان متاحاً على السيرفر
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
      console.error("[yt.js] send error:", e);
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: حصل خطأ أثناء إرسال الملف من يوتيوب");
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
handler.command = ["شغل", "play", "يوتيوب", "yt", "ytmp3", "ytmp4", "اغنية", "فيديو", "صوت", "يوت_اغنيه"];
handler.category = "downloads";
export default handler;
