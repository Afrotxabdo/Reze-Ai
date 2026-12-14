const MENU_IMG = "https://raw.githubusercontent.com/MohamedVex/Lora-Upload1/main/uploads/1794253862863.jpg";

async function fetchImageBuffer(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

const handler = async (m, { conn, args, command, cli }) => {
  const senderNum = m.sender.split("@")[0].split(":")[0];
  const status = {
    key: {
      participant: `${senderNum}@s.whatsapp.net`,
      remoteJid: "status@broadcast",
      fromMe: false,
    },
    message: {
      contactMessage: {
        displayName: `${m.pushName || "User"}`,
        vcard: `BEGIN:VCARD\nVERSION:3.0\nFN:${m.pushName || "User"}\nitem1.TEL;waid=${senderNum}:${senderNum}\nEND:VCARD`,
      },
    },
    participant: "0@s.whatsapp.net",
  };

  const CATEGORIES = [
    [1, "التـحـمـيـل", "downloads", "📂"],
    [2, "الـمـجـمـوعـات", "groups", "🐞"],
    [3, "الـمـلـصـقـات", "sticker", "🌄"],
    [4, "الـمـطـوريـن", "owners", "🇩🇪"],
    [5, "الادمــن", "admins", "👨🏻‍⚖️"],
    [6, "الالــعـاب", "games", "🎮"],
    [7, "الـتـرفـيـه والـمـرح", "fun", "🎭"],
    [8, "الـلـوجـو والـتـصـمـيـم", "logos", "🎨"],
    [9, "الـبـحـث", "search", "🔍"],
    [10, "الـذكـاء الاصـطـنـاعـي", "ai", "🤖"],
    [11, "الادوات والـتـحـويـلات", "tools", "🛠️"],
    [12, "الـبـوتـات الـفـرعـي", "sub", "♥️"],
    [13, "الـمـعـلـومـات", "info", "ℹ️"],
    [14, "الـجـيـف", "gif", "🎞️"],
    [15, "كـل الأوامـر", "all", "🪻"],
  ];

  const CATEGORY_ALIASES = {
    download: "downloads",
    downloads: "downloads",
    group: "groups",
    groups: "groups",
    general: "groups",
    sticker: "sticker",
    stickers: "sticker",
    owner: "owners",
    owners: "owners",
    admin: "admins",
    admins: "admins",
    game: "games",
    games: "games",
    fun: "fun",
    logo: "logos",
    logos: "logos",
    search: "search",
    sarech: "search",
    ai: "ai",
    tool: "tools",
    tools: "tools",
    sub: "sub",
    subs: "sub",
    subbot: "sub",
    subbots: "sub",
    info: "info",
    information: "info",
    gif: "gif",
    gifs: "gif",
  };

  const resolveCategory = (c) => {
    const rawCat = typeof c.category === "string" ? c.category.trim().toLowerCase() : "";
    if (rawCat && CATEGORY_ALIASES[rawCat]) {
      return CATEGORY_ALIASES[rawCat];
    }
    if (rawCat) return rawCat;
    if (c.owner) return "owners";
    return "tools";
  };

  const getCat = (n) => CATEGORIES.find((c) => c[0] === n);
  const selected = parseInt(args[0]);

  if (!selected && !args[0]) {
    const sections = [
      {
        title: "🪻 ~ الاقـسـام ~ 🪻",
        rows: CATEGORIES.map((c) => ({
          title: `⦑ ${c[0]} ⦒ ⦂ ${c[1]} ${c[3]}`,
          description: `↳ اضغط لعرض ${c[2] === "all" ? "جميع أوامر البوت" : `أوامر قسم ${c[1]}`}`,
          id: `${command} ${c[0]}`,
        })),
      },
    ];

    const menuText = `
رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا الَّذِينَ سَبَقُونَا بِالْإِيمَانِ
وَلَا تَجْعَلْ فِي قُلُوبِنَا غِلًّا لِّلَّذِينَ آمَنُوا رَبَّنَا إِنَّكَ رَءُوفٌ رَّحِيمٌ

  .─ִ╾ׄ─ִ─ִ╾ ࣪🪻.─ִ╾ׄ─ִ─ִ╾ ࣪
  
  *『 🪻 اهـلا → [ @${senderNum} ] 』*
  
  .─ִ╾ׄ─ִ─ִ╾ ࣪🪻.─ִ╾ׄ─ִ─ִ╾ ࣪

*🪻 ⇢ قـائـمـة الأوامـر*
_↳ اختار قسم من القائمة عشان يبعتلك اوامر القسم_`;

    const baseButtonPayload = {
      text: menuText,
      footer: "reze ⇆ 𝐛𝐲 : 𝐕𝐈𝐈𝟕",
      buttons: [
        {
          name: "single_select",
          params: {
            title: "الاوامر",
            sections: sections,
          },
        },
        {
          name: "cta_url",
          params: {
            display_text: "القناة",
            url: "https://whatsapp.com/channel/0029VacWb364dTnEKmVWd628",
            merchant_url: "https://whatsapp.com/channel/0029VacWb364dTnEKmVWd628",
          },
        },
      ],
      mentions: [m.sender],
      contextInfo: cli?.config?.info?.channel,
    };

    const imgBuffer = await fetchImageBuffer(MENU_IMG);
    let sent = false;

    if (imgBuffer) {
      try {
        await conn.buttonV3(
          m.chat,
          { ...baseButtonPayload, image: imgBuffer },
          { quoted: status },
        );
        sent = true;
      } catch (err) {
        console.warn("[menu.js] buttonV3 with image failed, retrying without image:", err?.message || err);
      }
    }

    if (!sent) {
      try {
        await conn.buttonV3(m.chat, baseButtonPayload, { quoted: status });
        sent = true;
      } catch (err) {
        console.warn("[menu.js] buttonV3 without image failed, falling back to text:", err?.message || err);
      }
    }

    if (!sent) {
      await conn.sendMessage(
        m.chat,
        {
          text: menuText,
          mentions: [m.sender],
          contextInfo: cli?.config?.info?.channel,
        },
        { quoted: status },
      );
    }
    return;
  }

  const cat = getCat(selected);
  if (!cat) {
    await conn.sendMessage(
      m.chat,
      {
        text: `🪻: اختار رقم صحيح من 1 لـ ${CATEGORIES.length}`,
        contextInfo: cli?.config?.info?.channel,
      },
      { quoted: status },
    );
    return;
  }

  const cmds = await cli.commands();
  const categoryCmds = cmds.filter((c) => {
    const cmdList = Array.isArray(c.command) ? c.command : [c.command];
    if (cmdList.includes("اوامر") || cmdList.includes("menu")) return false;
    if (cat[2] === "all") return true;
    return resolveCategory(c) === cat[2];
  });

  const cmdsList = categoryCmds
    .flatMap((c) => {
      const rawUsage = c.usage ?? c.useg ?? [];
      const list = Array.isArray(rawUsage) ? rawUsage : [rawUsage];
      return list
        .filter((u) => typeof u === "string" && u.trim())
        .map((cmd) => {
          const cleanCmd = cmd.trim().replace(/^[./]/, "");
          return `⦑ ${cat[3]} ⦒ ⦂ ${cleanCmd}`;
        });
    })
    .join("\n");

  if (!cmdsList.length) {
    await conn.sendMessage(
      m.chat,
      { text: "🪻: القسم فاضي", contextInfo: cli?.config?.info?.channel },
      { quoted: status },
    );
    return;
  }

  const sectionText = `*⪩ ${cat[2] === "all" ? "كـل أوامـر الـبـوت" : `قـسـم ${cat[1]}`} ${cat[3]} ↯ •*
── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── 

${cmdsList}

── ⋅ ⋅ ── 🪻 ── ⋅ ⋅ ── 
⦑ 🪻 ⦒ ⦂ ~ ${cli?.config?.info?.nameBot || "Reze_bot"} ↜ ⟦ رَبَّنَا اغْفِرْ لَنَا وَلِإِخْوَانِنَا ❤️ ⟧
> ⦂ 𝐫𝐞𝐳𝐞 ↚ 𝐛𝐲 : AFROTO ╷`.trim();

  try {
    await conn.linkPreview(
      m.chat,
      {
        text: sectionText,
        url: MENU_IMG,
        height: 438,
        width: 734,
        title: "𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊 🇪🇬 ~ 𝐂𝐡𝐚𝐧𝐧𝐞𝐥 🕷️",
        description: cat[2] === "all" ? "قـائـمـة جـمـيـع أوامـر الـبـوت 🪻" : `قـائـمـة أوامـر قـسـم ${cat[1]} ${cat[3]}`,
      },
      { quoted: status },
    );
  } catch (err) {
    console.warn("[menu.js] linkPreview failed, falling back to text:", err?.message || err);
    await conn.sendMessage(
      m.chat,
      {
        text: sectionText,
        contextInfo: cli?.config?.info?.channel,
      },
      { quoted: status },
    );
  }
};

handler.command = ["اوامر", "menu"];
export default handler;
