import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers } from '@whiskeysockets/baileys';
import pino from 'pino';
import { nexusMenu } from './menu.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let sock = null;
let currentPairingCode = null;

async function startBot(number) {
  const { state, saveCreds } = await useMultiFileAuthState(`./sessions/${number}`);
  sock = makeWASocket({
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: Browsers.macOS('Safari'),
    printQRInTerminal: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      if (shouldReconnect) startBot(number);
    }
    if (connection === 'open') console.log('NEXUS BOT CONNECTED:', number);
  });

  // .menu handler
  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || '';
    const jid = msg.key.remoteJid;

    if (text.trim() === '.menu') {
      await sock.sendMessage(jid, { image: { url: 'https://i.postimg.cc/6qdcFj0C/IMG-20261209-WA0180.jpg' }, caption: nexusMenu });
    }
    if (text.trim() === '.ping') {
      await sock.sendMessage(jid, { text: '*NEXUS BOT* > Pong! Speed: Fast ⚡' });
    }
    if (text.trim() === '.alive') {
      await sock.sendMessage(jid, { text: '*NEXUS BOT* is Alive ✅\nVersion: v4\nOwner: mohd' });
    }
    if (text.trim() === '.owner') {
      await sock.sendMessage(jid, { text: '*OWNER:* mohd\n*NUMBER:* 255773001107' });
    }
  });
  return sock;
}

// API: Generate Pairing Code
app.post('/api/pair', async (req, res) => {
  try {
    let { number } = req.body;
    number = number.replace(/[^0-9]/g, '');
    if (!number.startsWith('255')) return res.json({ error: 'Weka namba kuanzia 255, mfano 255773001107' });

    if (!sock) await startBot(number);
    // Baileys pairing code
    const code = await sock.requestPairingCode(number);
    currentPairingCode = code;
    res.json({ success: true, code, message: 'Ingiza hii code kwenye WhatsApp > Linked Devices > Link with phone number' });
  } catch (e) {
    console.log(e);
    res.json({ error: 'Imeshindikana, jaribu tena. Hakikisha namba ni sahihi.' });
  }
});

app.get('/api/status', (req, res) => res.json({ connected: !!sock }));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('NEXUS BOT running on', PORT));
