const normalizeId = (id = "") => {
  if (!id || typeof id !== "string") return "";
  const [user, server] = id.split("@");
  if (!server) return user.split(":")[0];
  return `${user.split(":")[0]}@${server}`;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getMemberIds = (u = {}) => {
  return [u.id, u.jid, u.lid, u.phoneNumber]
    .map(normalizeId)
    .filter(Boolean);
};

async function farz(m, { conn, participants, isAdmin, isOwner, isROwner }) {
  if (!m.isGroup) {
    return m.reply("هذا الأمر يعمل داخل الجروبات فقط.");
  }

  if (!isAdmin && !isOwner && !isROwner) {
    return m.reply("هذا الأمر متاح للمشرفين أو المطور فقط.");
  }

  let groupParticipants = Array.isArray(participants) ? participants : [];
  if (!groupParticipants.length) {
    try {
      const metadata = await conn.groupMetadata(m.chat);
      groupParticipants = metadata?.participants || [];
    } catch (err) {
      console.error("Error fetching groupMetadata in فرز:", err);
      return m.reply("تعذر جلب بيانات أعضاء الجروب. حاول مرة أخرى لاحقاً.");
    }
  }

  if (!groupParticipants.length) {
    return m.reply("لا يوجد أعضاء في الجروب.");
  }

  const botIds = new Set(
    [conn.user?.id, conn.user?.jid, conn.user?.lid]
      .map(normalizeId)
      .filter(Boolean)
  );

  const senderIds = new Set(
    [m.sender, m.key?.participant, m.key?.participantAlt]
      .map(normalizeId)
      .filter(Boolean)
  );

  const botMember = groupParticipants.find((u) =>
    getMemberIds(u).some((id) => botIds.has(id))
  );

  const isBotGroupAdmin = Boolean(
    botMember && (botMember.admin === "admin" || botMember.admin === "superadmin")
  );

  if (!isBotGroupAdmin) {
    return m.reply("يجب أن يكون البوت مشرفاً (admin) في الجروب لتنفيذ أمر الفرز.");
  }

  const targets = groupParticipants
    .filter((u) => {
      if (u.admin === "superadmin") return false;
      const memberIds = getMemberIds(u);
      if (memberIds.some((id) => botIds.has(id))) return false;
      if (memberIds.some((id) => senderIds.has(id))) return false;
      return Boolean(u.id);
    })
    .map((u) => u.id);

  if (!targets.length) {
    return m.reply("لا يوجد أعضاء مستهدفين للطرد.");
  }

  await m.reply(`جاري بدء عملية الفرز لطرد ${targets.length} عضو...`);

  const batchSize = 5;
  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    try {
      await conn.groupParticipantsUpdate(m.chat, batch, "remove");
      successCount += batch.length;
    } catch (batchErr) {
      console.error("Batch removal failed in فرز, retrying one by one:", batchErr);
      for (const userId of batch) {
        try {
          await conn.groupParticipantsUpdate(m.chat, [userId], "remove");
          successCount += 1;
        } catch (singleErr) {
          console.error(`Failed to remove ${userId} in فرز:`, singleErr);
          failCount += 1;
        }
      }
    }

    if (i + batchSize < targets.length) {
      await sleep(1000);
    }
  }

  return m.reply(
    `تم الانتهاء من عملية الفرز.\n` +
      `تم طرد: ${successCount}\n` +
      `فشل طرد: ${failCount}\n` +
      `الإجمالي المستهدف: ${targets.length}`
  );
}

farz.usage = ["فرز"];
farz.category = "owners";
farz.command = ["فرز"];
farz.group = true;
farz.botAdmin = true;

export default farz;
