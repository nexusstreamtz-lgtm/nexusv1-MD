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
const OWNER_NUMBER = process.env.OWNER_NUMBER || '255773001107';
const PREFIX = '.';
const menuText = require('./commands/menu.js');

let sock = null;
let currentPairingCode = null;
let currentNumber = null;
let isConnected = false;

// ====== BOT CORE ======
async function startBot(phoneNumber = null) {
    const authFolder = phoneNumber ? `sessions/${phoneNumber}` : 'sessions/main';
    if (!fs.existsSync(authFolder)) fs.mkdirSync(authFolder, { recursive: true });

    const { state, saveCreds } = await useMultiFileAuthState(authFolder);
    const { version } = await fetchLatestBaileysVersion();

    sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: ['NEXUS BOT', 'Chrome', '4.0.0'],
        syncFullHistory: false,
        markOnlineOnConnect: true,
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'open') {
            isConnected = true;
            console.log('✅ NEXUS BOT IMEUNGANISHWA! -', phoneNumber || 'main');
            currentPairingCode = null;
        }
        if (connection === 'close') {
            isConnected = false;
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('❌ Connection closed, reconnect:', shouldReconnect);
            if (shouldReconnect) setTimeout(() => startBot(phoneNumber), 3000);
            else {
                // Session ime-expire, futa
                try { fs.rmSync(authFolder, { recursive: true, force: true }); } catch(e){}
            }
        }
    });

    // ===== COMMANDS HANDLER =====
    sock.ev.on('messages.upsert', async ({ messages }) => {
        try {
            const m = messages[0];
            if (!m.message || m.key.fromMe) return;
            const from = m.key.remoteJid;
            const body = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || '';
            if (!body.startsWith(PREFIX)) return;

            const args = body.slice(1).trim().split(/ +/);
            const cmd = args.shift().toLowerCase();
            const text = args.join(' ');

            const reply = (txt) => sock.sendMessage(from, { text: txt }, { quoted: m });

            // MENU - KAMA KWENYE PICHA
            if (cmd === 'menu' || cmd === 'help' || cmd === 'allmenu') {
                // Tuma na picha juu kama kwenye screenshot yako
                await sock.sendMessage(from, {
                    image: { url: 'https://i.postimg.cc/6qdcFj0C/IMG-20261209-WA0180.jpg' },
                    caption: menuText(PREFIX)
                }, { quoted: m });
                return;
            }
            if (cmd === 'ping' || cmd === 'speed') return reply(`*NEXUS BOT v4*\n> Speed: ${Date.now() % 100}ms\n> Status: Online ✅\n> Owner: mohd`);
            if (cmd === 'alive') return reply(`*NEXUS BOT IMEWAKA 🔥*\n> Owner: mohd\n> Version: v4\n> Prefix: ${PREFIX}\n> Andika ${PREFIX}menu kuona commands`);
            if (cmd === 'owner') return reply(`*OWNER wa NEXUS BOT*\n> Jina: mohd\n> Namba: wa.me/${OWNER_NUMBER}\n> Bot: NEXUS v4`);
            if (cmd === 'pair') return reply(`Ili ku-pair bot yako, nenda kwenye website:\nhttps://your-render-link.onrender.com\nWeka namba yako na bonyeza GENERATE CODE`);

            // COMMANDS ZINGINE - placeholder ili zisikosee
            const groupCmds = ['add','antibadword','antibot','antiflood','antigroupstatus','antilink','antiporn','antiraid','antispam','antistatus','antitag','bye','del','ppgroup','groupinfo','groupname','inactive','kick','left','link','listadmin','mute','promote','purge','resetlink','revoke','schedule','setgdesc','staff','tag','tagall','top','unmute','welcome'];
            const funCmds = ['blague','character','compliment','dare','fact','flirt','gif','goodnight','meme','news','ppcp','quote','roseday','ship','stupid','trivia','truth','valentine'];
            const mediaCmds = ['instagram','video','apk','capcut','fb','img','mediafire','movie','pinterest','song','tiktok','twitter','wallpapers'];
            const aiCmds = ['tts','ai','chatbot','imagine','pixelart','gsticker','traduc'];
            const toolsCmds = ['attp','photo','sticker','tg','take','translate','url','vv','vv2'];

            if ([...groupCmds, ...funCmds, ...mediaCmds, ...aiCmds, ...toolsCmds].includes(cmd)) {
                return reply(`*NEXUS BOT v4*\n> Command *${PREFIX}${cmd}* imepokelewa ✅\n> Inafanyiwa kazi... Tafadhali subiri update ya v4.1\n\nAndika *${PREFIX}menu* kuona zote.`);
            }

        } catch (e) { console.log('Message error:', e.message); }
    });

    // Kama ni pairing mode
    if (phoneNumber && !state.creds.registered) {
        // Subiri kidogo sock ianzishe
        setTimeout(async () => {
            try {
                const code = await sock.requestPairingCode(phoneNumber);
                currentPairingCode = code;
                currentNumber = phoneNumber;
                console.log(`🔑 PAIRING CODE for ${phoneNumber}: ${code}`);
            } catch (e) {
                console.log('Pairing error:', e.message);
            }
        }, 3000);
    }
    return sock;
}

// ===== WEB API - GENERATOR =====
app.post('/api/pair', async (req, res) => {
    try {
        let { number } = req.body;
        if (!number) return res.json({ success: false, error: 'Weka namba' });
        // Safisha namba: 0773001107 -> 255773001107, +255 -> 255
        number = number.toString().replace(/[^0-9]/g, '');
        if (number.startsWith('0')) number = '255' + number.slice(1);
        if (number.startsWith('+')) number = number.slice(1);
        if (number.length < 10 || number.length > 15) return res.json({ success: false, error: 'Namba si sahihi. Mfano: 255773001107' });

        // Kama tayari kuna session, futa ya zamani ili upate code mpya
        const folder = `sessions/${number}`;
        // Usifute kama tayari connected
        if (sock && isConnected) {
            try { await sock.logout(); } catch(e){}
            sock = null;
            isConnected = false;
        }
        currentPairingCode = null;
        await startBot(number);

        // Ngoja code itoke (max 15 sec)
        let tries = 0;
        while (!currentPairingCode && tries < 30) {
            await new Promise(r => setTimeout(r, 500));
            tries++;
        }
        if (!currentPairingCode) return res.json({ success: false, error: 'Imeshindwa kutengeneza code. Jaribu tena.' });

        res.json({ success: true, code: currentPairingCode, number });
    } catch (e) {
        console.log(e);
        res.json({ success: false, error: e.message });
    }
});

app.get('/api/status', (req, res) => {
    res.json({ connected: isConnected, number: currentNumber, bot: 'NEXUS v4' });
});

app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/index.html')));

app.listen(PORT, () => {
    console.log(`🌐 NEXUS Web Generator ina run port ${PORT}`);
    // Anza bot ya main kama session ipo
    if (fs.existsSync('sessions/main/creds.json')) startBot();
});
