async function fetchJson(url, options = {}) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000), ...options });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchBuffer(url, headers = {}) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(120000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
      ...headers,
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const contentType = res.headers.get("content-type") || "";
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType };
}

const handler = async (m, { conn, text, cli }) => {
  const url = (text || "").trim();

  if (!url || !/tiktok\.com|vt\.tiktok/i.test(url)) {
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: ابعت رابط تيك توك صحيح");
  }

  try { await m.react("🔍"); } catch {}

  try {
    let videoUrl = null;
    let images = [];
    let title = "";

    // المحاولة الأولى: tikwm API
    try {
      const tikwm = await fetchJson("https://www.tikwm.com/api/", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `url=${encodeURIComponent(url)}&hd=1`,
      });
      if (tikwm?.code === 0 && tikwm?.data) {
        title = tikwm.data.title || "";
        if (Array.isArray(tikwm.data.images) && tikwm.data.images.length) {
          images = tikwm.data.images;
        } else {
          videoUrl = tikwm.data.hdplay || tikwm.data.play;
        }
      }
    } catch (err) {
      console.warn("[tik.js] tikwm failed:", err?.message || err);
    }

    // المحاولة الثانية: union-v fallback
    if (!videoUrl && !images.length) {
      try {
        const union = await (await import("meowsab")).Api.name("union-v");
        const data = await union.url("/download/tiktok", { url });
        if (data?.status && data?.url) {
          videoUrl = data.url;
        }
      } catch (err) {
        console.warn("[tik.js] union-v failed:", err?.message || err);
      }
    }

    if (images.length) {
      for (const imgUrl of images) {
        try {
          const { buffer } = await fetchBuffer(imgUrl);
          await conn.sendMessage(
            m.chat,
            {
              image: buffer,
              caption: title ? `🪻: ${title}` : undefined,
              contextInfo: cli?.config?.info?.channel,
            },
            { quoted: m }
          );
        } catch {}
      }
      try { await m.react("🪻"); } catch {}
      return;
    }

    if (!videoUrl) {
      try { await m.react("❌"); } catch {}
      return m.reply("🪻: مش لاقي الفيديو في تيك توك، تأكد إن الرابط صحيح ومش خاص");
    }

    try {
      const { buffer, contentType } = await fetchBuffer(videoUrl, {
        Accept: "video/mp4,video/*;q=0.9,*/*;q=0.8",
        Referer: "https://www.tiktok.com/",
      });
      if (buffer.length > 1024 && !contentType.includes("text/html")) {
        await conn.sendMessage(
          m.chat,
          {
            video: buffer,
            caption: title ? `🪻: ${title}` : "🪻: تم التحميل من تيك توك",
            mimetype: "video/mp4",
            contextInfo: cli?.config?.info?.channel,
          },
          { quoted: m }
        );
        try { await m.react("🪻"); } catch {}
        return;
      }
    } catch (err) {
      console.warn("[tik.js] buffer download failed:", err?.message || err);
    }

    await conn.sendMessage(
      m.chat,
      {
        text: `🪻: الفيديو جاهز على الرابط:\n${videoUrl}`,
        contextInfo: cli?.config?.info?.channel,
      },
      { quoted: m }
    );
    try { await m.react("🪻"); } catch {}
  } catch (e) {
    console.error("خطأ في تيك توك:", e);
    try { await m.react("❌"); } catch {}
    return m.reply("🪻: حصل خطأ أثناء التحميل من تيك توك");
  }
};

handler.usage = ["تيكتوك"];
handler.command = ["تيك", "تيكتوك", "tiktok", "tik"];
handler.category = "downloads";
export default handler;
