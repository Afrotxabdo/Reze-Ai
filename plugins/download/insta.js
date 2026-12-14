async function fetchBuffer(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(120000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const contentType = res.headers.get("content-type") || "";
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType };
}

const handler = async (m, { conn, text, cli }) => {
  const url = (text || "").trim();

  if (!url || !/instagram\.com|instagr\.am/i.test(url)) {
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: ابعت رابط انستجرام صحيح");
  }

  try { await m.react("🔍"); } catch {}

  try {
    const union = await (await import("meowsab")).Api.name("union-v");
    let data = null;

    for (const ep of ["/download/instagram", "/downloader/instagram"]) {
      try {
        const res = await union.url(ep, { url });
        if (res?.status && (res?.url || res?.downloads?.length || res?.media?.length)) {
          data = res;
          break;
        }
      } catch {}
    }

    if (!data) {
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: مش لاقي النتيجة في انستجرام أو الحساب خاص");
    }

    const mediaUrls = [];
    if (data.url) mediaUrls.push(data.url);
    if (Array.isArray(data.downloads)) {
      for (const d of data.downloads) if (d?.url) mediaUrls.push(d.url);
    }
    if (Array.isArray(data.media)) {
      for (const d of data.media) if (d?.url) mediaUrls.push(d.url);
    }

    if (!mediaUrls.length) {
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: مش لاقي رابط تحميل صالح في انستجرام");
    }

    for (const mediaUrl of mediaUrls) {
      const { buffer, contentType } = await fetchBuffer(mediaUrl);
      if (contentType.startsWith("image/")) {
        await conn.sendMessage(
          m.chat,
          {
            image: buffer,
            caption: "🪻: تم التحميل من انستجرام",
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
      } else {
        await conn.sendMessage(
          m.chat,
          {
            video: buffer,
            caption: "🪻: تم التحميل من انستجرام",
            mimetype: "video/mp4",
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
      }
    }

    try { await m.react("🪻"); } catch {}
  } catch (e) {
    console.error("خطأ في انستجرام:", e);
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: حصل خطأ أثناء التحميل من انستجرام");
  }
};

handler.usage = ["انستجرام"];
handler.command = ["انستا", "انستجرام", "instagram", "ig"];
handler.category = "downloads";
export default handler;
