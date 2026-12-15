import { Scrapy } from "meowsab";

const YT_REGEX = /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com\/(watch\?.*v=|shorts\/|embed\/|v\/)|youtu\.be\/)[\w-]+/i;

const handler = async (m, { conn, command, text }) => {
  const query = text?.trim();
  if (!query) {
    throw "*❲ ❤️ ❳ ~ حط رابط جنب الامر ~ ❲ 💙 ❳ *";
  }

  if (!YT_REGEX.test(query)) {
    throw "*❌ ~ الرابط مش صحيح ~ حط رابط يوتيوب صحيح*";
  }

  try {
    const isAudio = command === "يوت_اغنيه" || command === "ytmp3";

    await conn.sendMessage(m.chat, { react: { text: "⏳", key: m.key } });

    const res = await (isAudio ? Scrapy.ytmp3(query) : Scrapy.ytmp4(query));

    if (!res || !res.downloadUrl) {
      throw "❌ فشل في جلب رابط التحميل، جرب رابط آخر.";
    }

    const type = isAudio ? "اغـانـي" : "فيـديـوز";
    let caption = `*🐞 YouTube | يـوتـيـوب ${type} 🐞*\n\n`;
    caption += `*❲ 📽️ ❳ الـعـنـون:* ${res.title || "غير معروف"}\n`;
    caption += `*❲ 📢 ❳ الـقـنـاة:* ${res.channel || "غير معروف"}\n\n`;
    caption += `> _*جارٍ الإرسال...*_`;

    const messagePayload = { text: caption };
    if (res.thumbnail) {
      messagePayload.contextInfo = {
        externalAdReply: {
          title: res.title || "YouTube Download",
          body: "بواسطة: 𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊",
          thumbnailUrl: res.thumbnail,
          mediaType: 1,
          renderLargerThumbnail: true,
        },
      };
    }

    await conn.sendMessage(m.chat, messagePayload);

    await conn.sendMessage(
      m.chat,
      isAudio
        ? {
            audio: { url: res.downloadUrl },
            mimetype: "audio/mpeg",
          }
        : {
            video: { url: res.downloadUrl },
            caption: `*تم التحميل بنجاح: ${res.title || ""}*`,
          },
      { quoted: m }
    );
  } catch (e) {
    console.error("[yt error]:", e);
    throw "❌ حدث خطأ أثناء الاتصال بـ API التحميل. قد يكون الرابط غير مدعوم أو الـ API متوقف.";
  }
};

handler.command = ["يوت_اغنيه", "يوتيوب", "ytmp3", "ytmp4"];
export default handler;