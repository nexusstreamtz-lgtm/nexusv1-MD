const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const express = require('express');
const cors = require('cors');
const pino = require('pino');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
const PORT = process.env.PORT || 10000;
const PREFIX = '.';
const menuText = require('./commands/menu.js');
const sessions = new Map();

async function createSession(number) {
    if (sessions.has(number)) {
        try { sessions.get(number).sock?.end(); } catch(e){}
        sessions.delete(number);
    }
    const folder = `sessions/${number}`;
    if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(folder);
    const { version } = await fetchLatestBaileysVersion();
    const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['NEXUS BOT', 'Chrome', '4.0.0'],
        syncFullHistory: false,
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 10000,
    });
    const obj = { sock, code: null, connected: false, number };
    sessions.set(number, obj);
    sock.ev.on('creds.update', saveCreds);
    sock.ev.on('connection.update', (u) => {
        const { connection, lastDisconnect } = u;
        if (connection === 'open') {
            obj.connected = true; obj.code = null;
            console.log(`✅ CONNECTED: ${number}`);
        }
        if (connection === 'close') {
            obj.connected = false;
            const sc = lastDisconnect?.error?.output?.statusCode;
            console.log(`❌ CLOSED ${number} code:${sc}`);
            if (sc === DisconnectReason.loggedOut) {
                try { fs.rmSync(folder, { recursive: true, force: true }); } catch(e){}
                sessions.delete(number);
            }
        }
    });
    sock.ev.on('messages.upsert', async ({ messages }) => {
        try {
            const m = messages[0];
            if (!m.message || m.key.fromMe) return;
            const from = m.key.remoteJid;
            const body = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || '';
            if (!body.startsWith(PREFIX)) return;
            const args = body.slice(1).trim().split(/ +/);
            const cmd = args.shift().toLowerCase();
            const reply = (txt) => sock.sendMessage(from, { text: txt }, { quoted: m });
            if (cmd === 'menu' || cmd === 'help') {
                await sock.sendMessage(from, { image: { url: 'https://i.postimg.cc/6qdcFj0C/IMG-20261209-WA0180.jpg' }, caption: menuText(PREFIX) }, { quoted: m });
                return;
            }
            if (cmd === 'ping' || cmd === 'speed') return reply(`*NEXUS BOT v4*\n> Speed: ${Date.now()%100}ms\n> Status: Online ✅\n> Namba: ${number}`);
            if (cmd === 'alive') return reply(`*NEXUS BOT IMEWAKA 🔥*\n> Version: v4\n> Owner: mohd\n> Namba: ${number}\n> Andika ${PREFIX}menu`);
            if (cmd === 'owner') return reply(`*OWNER: mohd*\n> wa.me/255773001107`);
            if (cmd === 'pair') return reply(`Nenda web: fungua link ya bot, weka namba yako, GENERATE CODE`);
        } catch(e){ console.log(e.message); }
    });
    return obj;
}

app.post('/api/pair', async (req, res) => {
    try {
        let { number } = req.body;
        if (!number) return res.json({ success: false, error: 'Weka namba' });
        number = String(number).replace(/[^0-9]/g, '');
        if (number.startsWith('0')) number = '255' + number.slice(1);
        if (number.length < 10) return res.json({ success: false, error: 'Namba si sahihi. Mfano 255773001107' });
        if (sessions.has(number) && sessions.get(number).connected) {
            return res.json({ success: false, error: 'Namba hii tayari imeunganishwa! Tuma .menu' });
        }
        // Futa session ya zamani ili code mpya iwe safi
        const credsPath = `sessions/${number}/creds.json`;
        if (fs.existsSync(credsPath)) {
            try {
                const c = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
                if (c.registered) fs.rmSync(`sessions/${number}`, { recursive: true, force: true });
            } catch(e){}
        }
        const obj = await createSession(number);
        // NGOJA SOCKET IFUNGUE - hii ndio siri ya ku-connect
        await new Promise(r => setTimeout(r, 5000));
        try {
            const code = await obj.sock.requestPairingCode(number);
            obj.code = code;
            console.log(`🔑 CODE ${number}: ${code}`);
            return res.json({ success: true, code, number });
        } catch(e) {
            console.log('Pairing error:', e.message);
            return res.json({ success: false, error: 'Jaribu tena baada ya sekunde 10. Hakikisha WhatsApp iko updated na namba ni sahihi.' });
        }
    } catch(e){ res.json({ success: false, error: e.message }); }
});

app.get('/api/status/:number', (req, res) => {
    const s = sessions.get(req.params.number);
    res.json({ connected: s?.connected || false });
});
app.get('/api/status', (req, res) => {
    res.json({ total: sessions.size, users: [...sessions.entries()].map(([n,s])=>({number:n,connected:s.connected})) });
});
app.get('/', (req,res)=>res.sendFile(path.join(__dirname,'public/index.html')));
app.listen(PORT, async ()=>{
    console.log(`🌐 NEXUS BOT ina run port ${PORT}`);
    if (fs.existsSync('sessions')) {
        for (const n of fs.readdirSync('sessions')) {
            if (/^\d+$/.test(n)) { try{ await createSession(n); }catch(e){} }
        }
    }
});
