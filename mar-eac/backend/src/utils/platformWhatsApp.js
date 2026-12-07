// Sends a copy of an alert to the platform team's WhatsApp numbers
// (superadmin setting "alert_whatsapp_numbers", comma or newline separated). Best-effort.
const axios = require('axios');
const prisma = require('../config/database');

async function notifyPlatformWhatsApp(text) {
  const rows = await prisma.platformSettings.findMany({
    where: { key: { in: ['evolution_api_url', 'evolution_api_key', 'alert_whatsapp_numbers'] } },
  });
  const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const url = m.evolution_api_url || process.env.EVOLUTION_API_URL || '';
  const key = m.evolution_api_key || process.env.EVOLUTION_API_KEY || '';
  const numbers = String(m.alert_whatsapp_numbers || '').split(/[,\n;]/).map((n) => n.replace(/[^\d]/g, '')).filter((n) => n.length >= 8);
  if (!url || !key || !numbers.length) return { sent: 0 };
  const instance = process.env.EVOLUTION_INSTANCE || 'main';
  let sent = 0;
  for (const number of numbers) {
    try {
      await axios.post(`${url}/message/sendText/${instance}`, { number, textMessage: { text } },
        { headers: { apikey: key, 'Content-Type': 'application/json' }, timeout: 15000 });
      sent++;
    } catch (err) {
      console.error('[platformWhatsApp] send failed:', err.message);
    }
  }
  return { sent };
}

// Text of an assistance request, as sent to the platform team
const helpRequestText = (title, org, admin, missing) => [
  `🛟 ${title}`,
  `🏢 ${org.nameAr || org.name}`,
  `📧 ${admin?.email || org.email}`,
  org.phone ? `📞 ${org.phone}` : null,
  org.city ? `📍 ${org.city}` : null,
  missing.length ? `\nالمراحل الناقصة:\n${missing.map((x) => `• ${x}`).join('\n')}` : null,
].filter(Boolean).join('\n');

module.exports = { notifyPlatformWhatsApp, helpRequestText };
