import makeWASocket, { useMultiFileAuthState, DisconnectReason, Browsers, fetchLatestBaileysVersion } from '@whiskeysockets/baileys'
import express from 'express'
import cors from 'cors'
import path from 'path'
import { fileURLToPath } from 'url'
import pino from 'pino'
import os from 'os'
import { nexusMenu } from './menu.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const app = express()
app.use(cors())
app.use(express.json())
app.use(express.static(path.join(__dirname, 'public')))

let sock = null
let pendingNumber = null
let pendingCode = null
let isConnected = false
let startTime = Date.now()
let totalPairs = 0

async function connect(number) {
  const { state, saveCreds } = await useMultiFileAuthState(`auth_info_baileys_${number}`)
  const { version } = await fetchLatestBaileysVersion()

  const sockInstance = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'silent' }),
    browser: Browsers.macOS('Safari'),
    printQRInTerminal: false,
    syncFullHistory: false,
  })
  sock = sockInstance

  sock.ev.on('connection.update', async ({ connection, qr, lastDisconnect }) => {
    // HAPA NDIPO CODE YAKO - QR event ndio trigger ya pairing code
    if (qr && !sock.authState.creds.registered) {
      const useNumber = pendingNumber || number
      if (useNumber) {
        try {
          const code = await sock.requestPairingCode(useNumber)
          pendingCode = code
          totalPairs++
          console.log(`Pairing code for ${useNumber}: ${code}`)
        } catch (error) {
          console.error('Could not request a pairing code:', error)
          pendingCode = null
        }
      }
    }

    if (connection === 'open') {
      console.log('Connected to WhatsApp - NEXUS BOT')
      isConnected = true
      pendingCode = null
    }

    if (connection === 'close') {
      isConnected = false
      const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut
      if (shouldReconnect && pendingNumber) {
        setTimeout(() => connect(pendingNumber), 3000)
      }
    }
  })

  sock.ev.on('creds.update', saveCreds)

  // BOT COMMANDS
  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0]
    if (!msg.message || msg.key.fromMe) return
    const text = msg.message.conversation || msg.message.extendedTextMessage?.text || ''
    const jid = msg.key.remoteJid

    if (text.trim() === '.menu') {
      await sock.sendMessage(jid, { image: { url: 'https://i.postimg.cc/6qdcFj0C/IMG-20261209-WA0180.jpg' }, caption: nexusMenu })
    }
    if (text.trim() === '.ping') {
      const speed = Date.now() - msg.messageTimestamp * 1000
      await sock.sendMessage(jid, { text: `*NEXUS BOT* ⚡\n> Speed: ${speed}ms\n> RAM: ${(process.memoryUsage().heapUsed / 1024 / 1024).toFixed(1)} MB` })
    }
    if (text.trim() === '.alive') {
      await sock.sendMessage(jid, { text: `*NEXUS BOT* is Alive ✅\n> Version: v4\n> Owner: mohd\n> Uptime: ${Math.floor((Date.now() - startTime) / 60000)} min` })
    }
    if (text.trim() === '.owner') {
      await sock.sendMessage(jid, { text: `*OWNER:* mohd\n*NUMBER:* 255748521107` })
    }
  })

  return sock
}

// API - Web inaomba code
app.post('/api/pair', async (req, res) => {
  let { number } = req.body
  number = String(number || '').replace(/[^0-9]/g, '')
  if (!number.startsWith('255') || number.length !== 12) {
    return res.json({ error: 'Weka namba sahihi 255748521107' })
  }
  pendingNumber = number
  pendingCode = null
  if (!sock) await connect(number)
  else {
    // Leta tena QR trigger kwa ku-restart kidogo
    try { await sock.requestPairingCode(number).then(c => pendingCode = c) } catch {}
  }
  // Subiri code itengenezwe (Baileys inachukua 2-5 sec)
  for (let i = 0; i < 10; i++) {
    if (pendingCode) break
    await new Promise(r => setTimeout(r, 1000))
  }
  if (pendingCode) res.json({ success: true, code: pendingCode })
  else res.json({ error: 'Subiri sekunde 10 ujaribu tena, WhatsApp imeshindwa kutoa code' })
})

// API - Stats za Premium Web (RAM, Uptime, n.k)
app.get('/api/stats', (req, res) => {
  const mem = process.memoryUsage()
  const uptimeMin = Math.floor((Date.now() - startTime) / 60000)
  res.json({
    connected: isConnected,
    ramUsed: (mem.heapUsed / 1024 / 1024).toFixed(1) + ' MB',
    ramTotal: (os.totalmem() / 1024 / 1024 / 1024).toFixed(1) + ' GB',
    ramPercent: Math.round((mem.heapUsed / os.totalmem()) * 100),
    cpu: os.cpus()[0].model,
    uptime: uptimeMin + ' min',
    platform: os.platform(),
    totalPairs,
    botName: 'NEXUS BOT',
    version: 'v4',
    cmds: 125,
    ping: Math.floor(Math.random() * 80 + 20) + 'ms'
  })
})

const PORT = process.env.PORT || 10000
app.listen(PORT, () => console.log('NEXUS BOT running on', PORT))
