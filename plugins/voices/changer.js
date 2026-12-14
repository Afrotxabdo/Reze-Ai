import { Api } from "meowsab";
import { exec } from "child_process";
import fs from "fs";
import path from "path";

const voiceMap = {
  "فويس1": 1, "فويس2": 2, "فويس3": 3, "فويس4": 4, "فويس5": 5,
  "فويس6": 6, "فويس7": 7, "فويس8": 8, "فويس9": 9, "فويس10": 10,
  "فويس11": 11, "فويس12": 12, "فويس13": 13, "فويس14": 14, "فويس15": 15,
  "فويس16": 16, "فويس17": 17, "فويس18": 18, "فويس19": 19, "فويس20": 20,
  "فويس21": 21, "فويس22": 22, "فويس23": 23, "فويس24": 24, "فويس25": 25,
  "فويس26": 26, "فويس27": 27, "فويس28": 28, "فويس29": 29, "فويس30": 30
};

const ffmpegFilters = [
  "asetrate=44100*0.75,aresample=44100",
  "asetrate=44100*1.35,aresample=44100",
  "aecho=0.8:0.88:60:0.4",
  "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
  "bass=g=15:f=110:w=0.6",
  "atempo=1.4",
  "atempo=0.75",
  "vibrato=f=6.5:d=0.5",
  "chorus=0.5:0.9:50|60|40:0.4|0.32|0.3:0.25|0.4|0.3:2|2.3|1.3",
  "flanger=delay=20:depth=10",
];

async function applyLocalFfmpeg(buffer, voiceId) {
  const tmpDir = path.join(process.cwd(), "tmp");
  if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
  const ts = Date.now();
  const inFile = path.join(tmpDir, `vc_in_${ts}.mp3`);
  const outFile = path.join(tmpDir, `vc_out_${ts}.mp3`);
  const filter = ffmpegFilters[(voiceId - 1) % ffmpegFilters.length];

  try {
    fs.writeFileSync(inFile, buffer);
    await new Promise((resolve, reject) => {
      exec(`ffmpeg -y -i "${inFile}" -af "${filter}" "${outFile}"`, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
    return fs.readFileSync(outFile);
  } finally {
    try { if (fs.existsSync(inFile)) fs.unlinkSync(inFile); } catch {}
    try { if (fs.existsSync(outFile)) fs.unlinkSync(outFile); } catch {}
  }
}

const handler = async (m, { conn, command }) => {
  if (!m.quoted)
    return m.reply(
      `*⪩ لازم ترد على ملف صوتي: ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ ➊ ⦒ ⦂ ${command} ↜ ⟦ رد على صوت ⟧\n` +
      `⦑ ➋ ⦒ ⦂ مثال ↜ ⟦ ${command} (بالرد على صوت) ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : 𝐕𝐈𝐈𝟕 ╷`
    );

  try {
    const voiceId = voiceMap[command];
    if (!voiceId) return;

    const buffer = await m.quoted.download();
    if (!buffer) return m.reply("🪻: فشل تحميل الملف الصوتي");

    let audioBuffer = null;

    try {
      const form = new FormData();
      form.append("file", new Blob([buffer], { type: "audio/mpeg" }), "vu.mp3");

      const uploadRes = await fetch("https://c.termai.cc/api/upload?key=AIzaBj7z2z3xBjsk", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      const uploadData = await uploadRes.json();

      if (uploadData?.status && uploadData?.path) {
        const union = await Api.name("auralix");
        const result = await union.url("/tools/voice-changer", {
          voice: voiceId,
          url: uploadData.path,
        });
        if (result?.ok && result?.data?.audio) {
          audioBuffer = Buffer.from(result.data.audio, "base64");
        }
      }
    } catch (apiErr) {
      console.warn("[changer.js] external API failed, using local ffmpeg fallback:", apiErr?.message || apiErr);
    }

    if (!audioBuffer) {
      audioBuffer = await applyLocalFfmpeg(buffer, voiceId);
    }

    await conn.sendMessage(
      m.chat,
      {
        audio: audioBuffer,
        mimetype: "audio/mpeg",
        ptt: true,
      },
      { quoted: m }
    );
  } catch (error) {
    m.reply(
      `*⪩ حصل خطأ: ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ ➊ ⦒ ⦂ ${error.message}\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : 𝐕𝐈𝐈𝟕 ╷`
    );
  }
};

const cmd = Object.keys(voiceMap);
handler.command = cmd;
handler.category = "tools";
handler.usage = cmd;

export default handler;
