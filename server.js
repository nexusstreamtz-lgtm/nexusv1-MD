import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import pino from 'pino';

// FIX KUU HAPA - Baileys v6 inaitwa hivi
import pkg from '@whiskeysockets/baileys';
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } = pkg;

import { nexusMenu } from './menu.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

let sock = null;
let pairingNumber = null;

async function startBot(number) {
  const { state, saveCreds } = await useMultiFileAuthState(`./sessions/${number}`);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    auth: state,
    browser: Browsers.macOS('Safari'),
    printQRInTerminal: false,
    syncFullHistory: false,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === 'close') {
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('Connection closed, reconnect?', shouldReconnect);
      if (shouldReconnect) startBot(number);
    }
    if (connection === 'open') console.log('NEXUS BOT CONNECTED:', number);
  });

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
  });
  return sock;
}

app.post('/api/pair', async (req, res) => {
  try {
    let { number } = req.body;
    number = String(number || '').replace(/[^0-9]/g, '');
    if (!number.startsWith('255') || number.length !== 12) {
      return res.json({ error: 'Weka namba sahihi kuanzia 255, mfano 255748521107' });
    }

    if (!sock || pairingNumber !== number) {
      pairingNumber = number;
      await startBot(number);
      // Subiri socket ianze kidogo kabla ya kuomba code
      await new Promise(r => setTimeout(r, 1500));
    }

    const code = await sock.requestPairingCode(number);
    console.log('Pairing Code for', number, ':', code);
    res.json({ success: true, code, message: 'Ingiza hii code kwenye WhatsApp > Linked Devices > Link with phone number' });
  } catch (e) {
    console.log('PAIR ERROR:', e);
    sock = null;
    res.json({ error: 'Imeshindikana, jaribu tena baada ya sekunde 10. Hakikisha namba haijaunganishwa kwenye bot nyingine.' });
  }
});

app.get('/api/status', (req, res) => res.json({ connected: !!sock }));

const PORT = process.env.PORT || 10000;
app.listen(PORT, () => console.log('NEXUS BOT running on', PORT));
