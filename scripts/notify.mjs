#!/usr/bin/env node
// Envia as notificações push preparadas por update.mjs (depois que o site foi publicado).
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { parsePushConfig, sendPush } from './lib/webpush.mjs';

const OUTBOX = process.env.OUTBOX || path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'radar-outbox.json');
const configs = parsePushConfig(process.env.PUSH_CONFIG);

if (!fs.existsSync(OUTBOX)) {
  console.log('Nada para notificar nesta execução.');
  process.exit(0);
}
if (!configs.length) {
  console.log('Push não configurado (segredo PUSH_CONFIG vazio). Veja "Ajustes → Notificações push" no app.');
  process.exit(0);
}

const payload = JSON.parse(fs.readFileSync(OUTBOX, 'utf8'));
let ok = 0;
for (const [i, cfg] of configs.entries()) {
  const subject = cfg.subject && /^(https:|mailto:)/.test(cfg.subject) ? cfg.subject : 'mailto:radar-switch@example.com';
  try {
    const r = await sendPush(cfg.sub, payload, { pub: cfg.vapid.pub, priv: cfg.vapid.priv, subject }, {
      ttl: payload.type === 'test' ? 3600 : 2 * 86400,
      urgency: payload.type === 'test' ? 'high' : 'normal',
      topic: payload.type === 'test' ? 'radar-teste' : 'radar-promocoes',
    });
    if (r.ok) {
      ok++;
      console.log(`Aparelho ${i + 1}: enviado (${r.status}).`);
    } else if (r.status === 404 || r.status === 410) {
      console.log(`Aparelho ${i + 1}: inscrição expirada (${r.status}). Gere um novo código no app e atualize o segredo PUSH_CONFIG.`);
    } else {
      console.log(`Aparelho ${i + 1}: falhou (${r.status}) ${r.text}`);
    }
  } catch (e) {
    console.log(`Aparelho ${i + 1}: erro ${e.message}`);
  }
}
console.log(`Push: ${ok}/${configs.length} enviados (${payload.type}).`);
fs.rmSync(OUTBOX, { force: true });
