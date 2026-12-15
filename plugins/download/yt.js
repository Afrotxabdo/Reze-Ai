import ytdl from "@distube/ytdl-core";
import { exec } from "child_process";
import fs from "fs";
import path from "path";

const YT_REGEX = /(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com\/(?:watch\?.*v=|shorts\/|embed\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;

function getYtdlAgent() {
  try {
    const cookiesPath = path.join(process.cwd(), "cookies.json");
    if (fs.existsSync(cookiesPath)) {
      const cookies = JSON.parse(fs.readFileSync(cookiesPath, "utf8"));
      if (Array.isArray(cookies) && cookies.length) {
        return ytdl.createAgent(cookies);
      }
    }
  } catch (err) {
    console.warn("[yt.js] failed to load cookies.json:", err?.message || err);
  }
  return undefined;
}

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

async function downloadWithPiped(videoId, isMp3) {
  const instances = [
    "https://pipedapi.kavin.rocks",
    "https://pipedapi.adminforge.de",
    "https://api.piped.private.coffee",
  ];
  for (const base of instances) {
    try {
      const res = await fetch(`${base}/streams/${videoId}`, {
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const title = data?.title || "YouTube";
      const channel = data?.uploader || "YouTube";
      const thumbnail = data?.thumbnailUrl || "";

      if (isMp3) {
        const audioStreams = (data?.audioStreams || []).filter((s) => s?.url);
        audioStreams.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
        const pick = audioStreams[0];
        if (pick?.url) {
          const buf = await fetchBuffer(pick.url, 120000);
          if (buf && buf.length > 1024) {
            return { buffer: buf, title, channel, thumbnail };
          }
        }
      } else {
        const videoStreams = (data?.videoStreams || []).filter(
          (s) => s?.url && !s.videoOnly
        );
        const pick = videoStreams[0];
        if (pick?.url) {
          const buf = await fetchBuffer(pick.url, 120000);
          if (buf && buf.length > 1024) {
            return { buffer: buf, title, channel, thumbnail };
          }
        }
      }
    } catch {}
  }
  return null;
}

async function downloadWithYtdl(url, isMp3) {
  const agent = getYtdlAgent();
  const info = await ytdl.getInfo(url, agent ? { agent } : {});
  const title = info?.videoDetails?.title || "YouTube";
  const channel = info?.videoDetails?.author?.name || "YouTube";
  const thumbs = info?.videoDetails?.thumbnails || [];
  const thumbnail = thumbs[thumbs.length - 1]?.url || "";

  let format = null;

  if (isMp3) {
    const audioFormats = info.formats
      .filter((f) => f.hasAudio && !f.hasVideo && f.url)
      .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));
    format =
      audioFormats[0] ||
      info.formats.find((f) => f.hasAudio && f.url) ||
      info.formats.find((f) => f.url);
  } else {
    const videoFormats = info.formats
      .filter((f) => f.hasVideo && f.hasAudio && f.url)
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    format =
      videoFormats[0] ||
      info.formats.find((f) => f.hasVideo && f.url) ||
      info.formats.find((f) => f.url);
  }

  if (!format) {
    throw new Error("لم يتم العثور على صيغة قابلة للتحميل لهذا الفيديو");
  }

  if (format.url) {
    const directBuf = await fetchBuffer(format.url, 120000);
    if (directBuf && directBuf.length > 1024) {
      return { buffer: directBuf, title, channel, thumbnail };
    }
  }

  const stream = ytdl.downloadFromInfo(info, { format });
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
    }

    const idMatch = targetUrl.match(YT_REGEX);
    const videoId = idMatch?.[1] || "";
    if (videoId && !videoThumb) {
      videoThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }

    try { await m.react("⏳"); } catch {}

    let mediaBuffer = null;
    let lastError = "";

    // 1) @distube/ytdl-core (مع cookies.json لو موجودة)
    try {
      const res = await downloadWithYtdl(targetUrl, isMp3);
      if (res?.buffer && res.buffer.length > 1024) {
        mediaBuffer = res.buffer;
        videoTitle = res.title || videoTitle;
        videoChannel = res.channel || videoChannel;
        videoThumb = res.thumbnail || videoThumb;
      }
    } catch (err) {
      lastError = err?.message || String(err);
    }

    // 2) Piped API كبديل خارجي لا يحتاج كوكيز
    if (!mediaBuffer && videoId) {
      try {
        const res = await downloadWithPiped(videoId, isMp3);
        if (res?.buffer && res.buffer.length > 1024) {
          mediaBuffer = res.buffer;
          videoTitle = res.title || videoTitle;
          videoChannel = res.channel || videoChannel;
          videoThumb = res.thumbnail || videoThumb;
        }
      } catch (err) {
        if (!lastError) lastError = err?.message || String(err);
      }
    }

    // 3) yt-dlp المحلي
    if (!mediaBuffer) {
      try {
        const buf = await downloadWithYtDlp(targetUrl, isMp3);
        if (buf && buf.length > 1024) mediaBuffer = buf;
      } catch {}
    }

    if (!mediaBuffer) {
      try { await m.react("❌"); } catch {}
      const needsCookies = /bot|sign in|403/i.test(lastError);
      return m.reply(
        needsCookies
          ? `🪻: يوتيوب حظر IP السيرفر (${lastError}).\nلحلها نهائياً: ارفع ملف cookies.json في المجلد الرئيسي للبوت.`
          : `🪻: فشل تحميل الملف من يوتيوب\nالسبب: ${lastError || "غير معروف"}`
      );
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
      return m.reply(`🪻: حصل خطأ أثناء إرسال الملف: ${e?.message || e}`);
    }
  }

  // مسار البحث والعرض بالأزرار
  try {
    let results = [];
    if (YT_REGEX.test(query)) {
      const idMatch = query.match(YT_REGEX);
      const videoId = idMatch[1];
      let title = "YouTube Video";
      let channel = "YouTube";
      let duration = "غير معروف";
      try {
        const agent = getYtdlAgent();
        const info = await ytdl.getBasicInfo(query, agent ? { agent } : {});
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
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        },
      ];
    } else {
      results = await searchYouTube(query, 5);
    }

    if (!results.length) {
      try { await m.react("❌"); } catch {}
      return m.reply("❌ تعذر العثور على نتائج حالياً، حاول مرة أخرى لاحقاً.");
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
        } catch {}
      }
      if (!sent) {
        try {
          await conn.buttonV3(m.chat, buttonV3Payload, { quoted: m });
          sent = true;
        } catch {}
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
