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

function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

async function downloadWithVreden(url, isMp3) {
  const mod = await import("@vreden/youtube_scraper");
  const yt = mod?.default || mod;
  const res = isMp3 ? await yt.ytmp3(url, 128) : await yt.ytmp4(url, 360);
  const dlUrl =
    res?.download?.url ||
    res?.result?.download?.url ||
    res?.url ||
    res?.downloadUrl;

  if (!dlUrl) return null;

  const title = res?.metadata?.title || res?.title || "YouTube";
  const channel = res?.metadata?.author?.name || res?.author || "YouTube";
  const thumbnail = res?.metadata?.thumbnail || res?.thumbnail || "";

  const buf = await fetchBuffer(dlUrl, 120000);
  if (buf && buf.length > 1024) {
    return { buffer: buf, title, channel, thumbnail };
  }
  return { directUrl: dlUrl, title, channel, thumbnail };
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

async function downloadWithYoutubei(videoId, isMp3) {
  if (!videoId) return null;
  const { Innertube } = await import("youtubei.js");
  const yt = await Innertube.create({ generate_session_locally: true });
  const info = await yt.getBasicInfo(videoId);
  const title = info?.basic_info?.title || "YouTube";
  const channel = info?.basic_info?.author || "YouTube";
  const thumbnail = info?.basic_info?.thumbnail?.[0]?.url || "";

  const stream = await yt.download(videoId, {
    type: isMp3 ? "audio" : "video+audio",
    quality: "best",
    format: "mp4",
    client: "ANDROID",
  });

  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  const buffer = Buffer.concat(chunks);
  if (buffer.length > 1024) {
    return { buffer, title, channel, thumbnail };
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

  let candidates = [];
  if (isMp3) {
    const audioOnly = info.formats
      .filter((f) => f.hasAudio && !f.hasVideo && f.url)
      .sort((a, b) => (b.audioBitrate || 0) - (a.audioBitrate || 0));
    const muxed = info.formats.filter((f) => f.hasAudio && f.hasVideo && f.url);
    candidates = [...audioOnly.slice(0, 3), ...muxed.slice(0, 2)];
  } else {
    const muxed = info.formats
      .filter((f) => f.hasVideo && f.hasAudio && f.url)
      .sort((a, b) => (b.height || 0) - (a.height || 0));
    candidates = muxed.slice(0, 4);
  }

  if (!candidates.length) {
    throw new Error("لم يتم العثور على صيغة قابلة للتحميل لهذا الفيديو");
  }

  let lastErr = null;
  for (const format of candidates) {
    if (format.url) {
      const directBuf = await fetchBuffer(format.url, 120000);
      if (directBuf && directBuf.length > 1024) {
        return { buffer: directBuf, title, channel, thumbnail };
      }
    }
    try {
      const stream = ytdl.downloadFromInfo(info, { format });
      const buffer = await streamToBuffer(stream);
      if (buffer && buffer.length > 1024) {
        return { buffer, title, channel, thumbnail };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("Status code: 403");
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
  const targetUrl = (text || "").trim();

  if (!targetUrl || !YT_REGEX.test(targetUrl)) {
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: حط رابط يوتيوب صحيح جنب الأمر");
  }

  const idMatch = targetUrl.match(YT_REGEX);
  const videoId = idMatch?.[1] || "";
  const isMp3 = ["يوت_اغنيه", "ytmp3"].includes(command.toLowerCase());
  const isMp4 = ["يوتيوب", "ytmp4"].includes(command.toLowerCase());

  try { await m.react("⏳"); } catch {}

  let mediaBuffer = null;
  let directUrl = "";
  let videoTitle = "YouTube";
  let videoChannel = "YouTube";
  let videoThumb = videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "";
  let lastError = "";

  if (isMp3 || isMp4) {
    try {
      const res = await downloadWithVreden(targetUrl, isMp3);
      if (res?.buffer && res.buffer.length > 1024) {
        mediaBuffer = res.buffer;
        videoTitle = res.title || videoTitle;
        videoChannel = res.channel || videoChannel;
        videoThumb = res.thumbnail || videoThumb;
      } else if (res?.directUrl) {
        directUrl = res.directUrl;
        videoTitle = res.title || videoTitle;
        videoChannel = res.channel || videoChannel;
        videoThumb = res.thumbnail || videoThumb;
      }
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }

  if (!mediaBuffer && !directUrl && videoId) {
    try {
      const res = await downloadWithYoutubei(videoId, isMp3);
      if (res?.buffer && res.buffer.length > 1024) {
        mediaBuffer = res.buffer;
        videoTitle = res.title || videoTitle;
        videoChannel = res.channel || videoChannel;
        videoThumb = res.thumbnail || videoThumb;
      }
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }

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
      lastError = err?.message || String(err);
    }
  }

  if (!mediaBuffer && !directUrl && videoId) {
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

  if (!mediaBuffer && !directUrl) {
    try {
      const buf = await downloadWithYtDlp(targetUrl, isMp3);
      if (buf && buf.length > 1024) mediaBuffer = buf;
    } catch {}
  }

  if (!mediaBuffer && !directUrl) {
    try { await m.react("❌"); } catch {}
    return m.reply(`🪻: فشل تحميل الملف من يوتيوب\nالسبب: ${lastError || "غير معروف"}`);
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
          audio: mediaBuffer || { url: directUrl },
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
          video: mediaBuffer || { url: directUrl },
          caption: `*تم التحميل بنجاح: ${videoTitle}*`,
          mimetype: "video/mp4",
          contextInfo: cli?.config?.info?.channel,
        },
        { quoted: m }
      );
    }

    try { await m.react("🪻"); } catch {}
  } catch (e) {
    console.error("[yt.js] send error:", e);
    try { await m.react("❌"); } catch {}
    return m.reply(`🪻: حصل خطأ أثناء إرسال الملف: ${e?.message || e}`);
  }
};

handler.usage = ["يوت_اغنيه", "يوتيوب", "ytmp3", "ytmp4"];
handler.category = "downloads";
handler.command = ["يوت_اغنيه", "يوتيوب", "ytmp3", "ytmp4"];

export default handler;
