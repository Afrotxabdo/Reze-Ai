import { Sticker, StickerTypes } from "wa-sticker-formatter";
import { execSync } from "child_process";

function hasFfmpeg() {
  try {
    execSync("which ffmpeg", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const handler = async (m, { conn, text, command }) => {
  const q = m.quoted || m;
  const mime = q.mimetype || q.msg?.mimetype || "";

  if (!/image|video|webp/.test(mime))
    return m.reply(
      `*⪩ لازم ترد على صورة أو فيديو: ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ ➊ ⦒ ⦂ ${command} ↜ ⟦ رد على صورة أو فيديو ⟧\n` +
      `⦑ ➋ ⦒ ⦂ ${command} اسم | مؤلف ↜ ⟦ لتحديد الاسم والمؤلف ⟧\n` +
      `⦑ ➌ ⦒ ⦂ مثال ↜ ⟦ ${command} reze | VII7 ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`
    );

  const isVideo = /video/.test(mime);

  if (isVideo && (q.msg?.seconds || q.seconds || 0) > 10)
    return m.reply(
      `*⪩ الفيديو طويل: ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ ➊ ⦒ ⦂ الفيديو لازم يكون ↜ ⟦ 10 ثواني أو أقل ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`
    );

  if (isVideo && !hasFfmpeg()) {
    return m.reply(
      `🪻: السيرفر معلهوش برنامج *ffmpeg* لتحويل الفيديو لستيكر.\n` +
      `جرب الأمر بالرد على *صورة*، أو ثبّت \`ffmpeg\` على الاستضافة.`
    );
  }

  try {
    const buffer = await q.download();
    if (!buffer)
      return m.reply(
        `*⪩ فشل تحميل الملف: ↯ •*\n` +
        `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
        `⦑ ➊ ⦒ ⦂ حاول تاني\n\n` +
        `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
        `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`
      );

    const [pack, author] = (text || "").split("|").map((v) => v.trim());
    const packName = pack || "VA";
    const authorName = author || "@VA4_";

    let sent = false;
    if (isVideo) {
      try {
        await conn.Sticker(
          m.chat,
          {
            file: buffer,
            audio: buffer,
            pack: packName,
            author: authorName,
            full: false,
          },
          { quoted: m }
        );
        sent = true;
      } catch (err) {
        console.warn("[audio-sticker.js] conn.Sticker with audio failed:", err?.message || err);
      }
    }

    if (!sent) {
      try {
        const sticker = new Sticker(buffer, {
          pack: packName,
          author: authorName,
          type: StickerTypes.FULL,
          quality: 70,
        });
        const stickerBuf = await sticker.toBuffer();
        await conn.sendMessage(m.chat, { sticker: stickerBuf }, { quoted: m });
        sent = true;
      } catch (err) {
        console.warn("[audio-sticker.js] wa-sticker-formatter failed:", err?.message || err);
      }
    }

    if (!sent && typeof conn.Sticker === "function") {
      await conn.Sticker(
        m.chat,
        {
          file: buffer,
          pack: packName,
          author: authorName,
          full: false,
        },
        { quoted: m }
      );
    }
  } catch (e) {
    console.error("خطأ في أمر ستيكر الصوت:", e);
    return m.reply(
      `*⪩ فشل إنشاء الستيكر بالصوت: ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ ➊ ⦒ ⦂ ${e.message}\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`
    );
  }
};

handler.usage = ["ملصق_صوت"];
handler.command = ["ملصق_صوت", "ستيكر_صوت"];
handler.category = "stickers";
export default handler;
