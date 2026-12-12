'use strict';
// The recovery code stays on the devices. The server receives a separate access token
// and ciphertext sealed with a fresh IV for each revision.
const MonkCloud = (() => {
  const url = 'https://pmuyihfgnvgjkknbpwyy.supabase.co/rest/v1/rpc/monk_sync';
  const apiKey = 'sb_publishable_vTCiOSdcxBspbLdGNDYe0g_CraqpU8v';
  const utf8 = new TextEncoder();
  function base64(bytes) {
    let raw = '';
    for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return btoa(raw);
  }
  async function open(code, merge) {
    code = code.trim();
    if (!/^[A-Za-z0-9_-]{43}$/.test(code)) throw Error('Confira o código de recuperação.');
    const seed = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const secret = await crypto.subtle.importKey('raw', seed, 'HKDF', false, ['deriveBits']);
    const derive = label => crypto.subtle.deriveBits({name:'HKDF', hash:'SHA-256',
      salt:utf8.encode('monk-diary-v1'), info:utf8.encode(label)}, secret, 256);
    const token = Array.from(new Uint8Array(await derive('access')), n => n.toString(16).padStart(2,'0')).join('');
    const key = await crypto.subtle.importKey('raw', await derive('diary'), 'AES-GCM', false, ['encrypt','decrypt']);
    let revision = -1, remote = {}, confirmed;
    const stats={sent:0,received:0,revision};
    async function rpc(ciphertext = null) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const body=JSON.stringify({p_token:token,p_revision:revision,p_ciphertext:ciphertext});
        stats.sent+=utf8.encode(body).length;
        const result = await fetch(url, {method:'POST', redirect:'error', credentials:'omit', cache:'no-store',
          signal:controller.signal, headers:{apikey:apiKey, 'Content-Type':'application/json'},
          body});
        if ([401,403].includes(result.status)) throw Error('Código de recuperação recusado.');
        if (!result.ok) throw Error('Supabase indisponível (' + result.status + ').');
        const row = await result.json();
        stats.received+=utf8.encode(JSON.stringify(row)).length;
        stats.revision=row.revision;
        if (!Number.isSafeInteger(row?.revision) || row.revision < 0) throw Error('Resposta de sincronização inválida.');
        return row;
      } finally { clearTimeout(timer); }
    }
    async function accept(row) {
      if (row.revision === revision) return;
      let decoded = {};
      if (row.revision > 0) {
        if (!row.ciphertext) throw Error('Cópia remota incompleta.');
        const bytes = Uint8Array.from(atob(row.ciphertext), c => c.charCodeAt(0));
        const plain = await crypto.subtle.decrypt({name:'AES-GCM', iv:bytes.slice(0,12)}, key, bytes.slice(12));
        decoded = merge(JSON.parse(new TextDecoder().decode(plain)));
      }
      revision = row.revision;
      remote = decoded;
    }
    function confirm(local,next) {
      // Only immutable journal revisions may reuse the cheap idle path.
      confirmed = Object.keys(next).every(k => next[k].n === local[k]?.n &&
        next[k].device === local[k]?.device) ? local : next;
      return confirmed;
    }
    async function sync(local) {
      stats.sent=stats.received=0;
      const row = await rpc();
      if (row.revision===revision && local===confirmed) return local;
      await accept(row);
      for (let attempt = 0; attempt < 4; attempt++) {
        const next = merge(remote, local);
        if (Object.keys(next).every(k => next[k] === remote[k])) return confirm(local,next);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const body = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM', iv}, key, utf8.encode(JSON.stringify(next))));
        const packet = new Uint8Array(iv.length + body.length);
        packet.set(iv); packet.set(body, iv.length);
        const row = await rpc(base64(packet));
        if (row.saved) {
          revision = row.revision;
          remote = next;
          return confirm(local,next);
        }
        await accept(row);
      }
      throw Error('Outro aparelho está atualizando o diário. Tentaremos novamente.');
    }
    return {stats,sync, verify: async () => accept(await rpc())};
  }
  return {open};
})();
if (typeof module !== 'undefined') module.exports = MonkCloud;
