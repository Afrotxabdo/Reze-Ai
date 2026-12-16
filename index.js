import { Client } from "meowsab";
import { subBots, subs } from "./system/sub.js";
import { api } from "./system/api.js";
import "meowsab/safe";
import "./system/database.js";
import * as baileys from "baileys";
import notifications from "./system/notifications.js";
import path from "node:path";

try {
  const { default: ffmpegPath } = await import("ffmpeg-static");
  if (ffmpegPath) {
    process.env.FFMPEG_PATH = ffmpegPath;
    const ffmpegDir = (await import("path")).dirname(ffmpegPath);
    if (process.env.PATH && !process.env.PATH.includes(ffmpegDir)) {
      process.env.PATH = `${ffmpegDir}:${process.env.PATH}`;
    }
  }
} catch {}

/* ========== Client Config ======== */

const client = new Client({
  // commands
  plugsdir: "plugins",
  prefix: [],

  // baileys
  library: [baileys],

  // session
  sessionStorage: {
    type: "sqlite",          
    path: "./session",
  },

  // pairing code
  login: {
    method: "pair",
    number: "201507075790",
    code: "REZE1234",
  },

  // owners
  owners: [
    { jid: "201067999523@s.whatsapp.net", lid: "264609126691001@lid" },
    { jid: "212786887234@s.whatsapp.net", lid: "259575676723224@lid" },
    { jid: "201159383017@s.whatsapp.net", lid: "218846518612131@lid" },
    { lid: "1838246064203@lid" },
    { jid: "201001055223@s.whatsapp.net", lid: "79388846629089@lid" },
    { username: "3bdo_3froto1" },  
  ],

  // control settings
  settings: {
    message_owner_only: false,
    private_mode: false,
    message_group_only: false,
    no_message_baileys: false,
    from_me: false,
  },
});

/* ========== Config Info ======== */

const { config } = client;

config.info = {
  nameBot: "𝐑𝐞𝐳𝐞 𝐁𝐨𝐭",
  title: "𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊 🇪🇬 ~ 𝐂𝐡𝐚𝐧𝐧𝐞𝐥 🕷️",
  channel: {
    isForwarded: true,
    forwardingScore: 1,
    forwardedNewsletterMessageInfo: {
      newsletterJid: "120363291329944922@newsletter",
      newsletterName: "𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊 🇪🇬 ~ 𝐂𝐡𝐚𝐧𝐧𝐞𝐥 🕷️",
      serverMessageId: 0,
    },
  },
  newsletter: {
    name: "𝐵𝛩𝑇 𝐖𝐇𝐀𝐓𝐒𝐀𝐏𝐏 𝐁𝐋𝐀𝐂𝐊 🇪🇬 ~ 𝐂𝐡𝐚𝐧𝐧𝐞𝐥 🕷️",
    jid: "120363291329944922@newsletter",
  },
  images: [
    "https://raw.githubusercontent.com/MohamedVex/Lora-Upload1/main/uploads/1791910619812.jpg",
    "https://raw.githubusercontent.com/MohamedVex/Lora-Upload1/main/uploads/1791910652175.jpg",
    "https://raw.githubusercontent.com/MohamedVex/Lora-Upload1/main/uploads/1791910673893.jpg",
    "https://raw.githubusercontent.com/MohamedVex/Lora-Upload1/main/uploads/1791910702904.jpg",
  ],
};

/* ========== Send the error to owner ======== */

const conn = client.sock;
const owner = client.owners?.[0]?.jid;

client.on("error", async (err) => {
  if (!conn || !owner) return;

  const errorText = String(err?.stack || err?.message || err).slice(0, 3500);

  try {
    await conn.sendMessage(owner, { text: errorText });
  } catch (e) {
    console.error("Failed to send error:", e);
  }
});

/* ========== Notification ======== */

const plugins = client.plug();
plugins.notification(notifications);
/* ========== Starting & Server ======== */

const start = async () => {
  await client.connect();
  await subBots(client);
  await subs.start()
  await api({ client, subs })
};

start().catch((err) => {
  console.error("❌ Startup error:", err.message);
});
