const handler = async (m, { conn, text, cli }) => {
  try {
    let target = m.quoted?.sender || m.mentionedJid?.[0] || "";

    if (!target && text?.trim()) {
      const clean = text.trim();
      if (clean.includes("@")) {
        target = clean;
      } else {
        const digits = clean.replace(/[^0-9]/g, "");
        if (digits) target = `${digits}@s.whatsapp.net`;
      }
    }

    if (!target) {
      target = m.sender;
    }

    let lid = target.endsWith("@lid") ? target : null;
    let jid = target.endsWith("@s.whatsapp.net") ? target : null;

    // 1) البحث في بيانات الجروب الحالي (participants)
    if (m.isGroup) {
      try {
        const meta = await conn.groupMetadata(m.chat);
        const found = (meta?.participants || []).find(
          (p) =>
            p.id === target ||
            p.lid === target ||
            p.jid === target ||
            p.phoneNumber === target
        );
        if (found) {
          if (!lid && found.lid) lid = found.lid;
          if (!lid && found.id?.endsWith("@lid")) lid = found.id;
          if (!jid && found.phoneNumber) jid = found.phoneNumber;
          if (!jid && found.jid) jid = found.jid;
          if (!jid && found.id?.endsWith("@s.whatsapp.net")) jid = found.id;
        }
      } catch {}
    }

    // 2) البحث عبر lidMapping في Baileys
    try {
      const lidMap = conn.signalRepository?.lidMapping;
      if (lidMap) {
        if (!lid && jid && typeof lidMap.getLIDForPN === "function") {
          lid = await lidMap.getLIDForPN(jid);
        }
        if (!jid && lid && typeof lidMap.getPNForLID === "function") {
          jid = await lidMap.getPNForLID(lid);
        }
      }
    } catch {}

    // 3) البحث عبر onWhatsApp لو متاح رقم
    if (!lid && jid) {
      try {
        const res = await conn.onWhatsApp(jid.split("@")[0]);
        if (res?.[0]?.lid) lid = res[0].lid;
      } catch {}
    }

    const replyText =
      `*⪩ مـعـلـومـات الـحـسـاب ↯ •*\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n\n` +
      `⦑ 🆔 ⦒ ⦂ LID ↜ ⟦ ${lid || "غير متاح"} ⟧\n` +
      `⦑ 📱 ⦒ ⦂ JID ↜ ⟦ ${jid || "غير متاح"} ⟧\n\n` +
      `── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── \n` +
      `> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`;

    await conn.sendMessage(
      m.chat,
      {
        text: replyText,
        mentions: [target],
        contextInfo: cli?.config?.info?.channel,
      },
      { quoted: m }
    );
  } catch (e) {
    console.error("[lid.js error]:", e);
    return m.reply(`🪻: حصل خطأ: ${e?.message || e}`);
  }
};

handler.usage = ["lid", "ايدي"];
handler.command = ["lid", "ايدي", "id", "اي_دي"];
handler.category = "tools";

export default handler;
