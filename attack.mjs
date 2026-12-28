const TOKEN = process.env.BITFI_TOKEN || 'eyJhbGciOiJFUzI1NiIsImtpZCI6IjIyODI0MTcxLTM3MGItNGJmZC1hYmJhLTdlMjhkOWI3NTQ5NCIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL3V1bHRxZWZ3YWxoeHZtY3l6aWhsLnN1cGFiYXNlLmNvL2F1dGgvdjEiLCJzdWIiOiJjNmQ4YjFmYi03ZWYxLTQ4NGQtOTdlZS03N2Y0Y2Y5NzZiMjYiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoxNzk4NDY3NzAwLCJpYXQiOjE3OTg0NjQxMDAsImVtYWlsIjoia2FzZXkuc2VpZG9uQGZ1bGxjb250Lm9yZyIsInBob25lIjoiIiwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiZW1haWwiLCJwcm92aWRlcnMiOlsiZW1haWwiXX0sInVzZXJfbWV0YWRhdGEiOnsiY291bnRyeSI6IlVTIiwiZW1haWwiOiJrYXNleS5zZWlkb25AZnVsbGNvbnQub3JnIiwiZW1haWxfdmVyaWZpZWQiOnRydWUsInBob25lX3ZlcmlmaWVkIjpmYWxzZSwic3BvbnNvcl91c2VybmFtZSI6IkJpdEZpIiwic3ViIjoiYzZkOGIxZmItN2VmMS00ODRkLTk3ZWUtNzdmNGNmOTc2YjI2IiwidGVybXNfdmVyc2lvbiI6IjIwMjYtMTIifSwicm9sZSI6ImF1dGhlbnRpY2F0ZWQiLCJhYWwiOiJhYWwyIiwiYW1yIjpbeyJtZXRob2QiOiJ0b3RwIiwidGltZXN0YW1wIjoxNzk4NDQwODk4fSx7Im1ldGhvZCI6Im90cCIsInRpbWVzdGFtcCI6MTc5ODQwNjkzMH1dLCJzZXNzaW9uX2lkIjoiNTM3MDRlMmUtYWViMy00OTQ2LWJlYjAtMjc4OWYxNGNkZTQyIiwiaXNfYW5vbnltb3VzIjpmYWxzZX0.zDyXkHrpWYPlT8WER5bROjUmgSCFq3oS9xb13-rqDqVQ7EAZAraEqVBtnRvSQQXfGN7amVCpUOdaCBVSIA_pMQ';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV1bHRxZWZ3YWxoeHZtY3l6aWhsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk2MzA5ODAsImV4cCI6MjEwNTIwNjk4MH0.4eaBFBavT2k89Aveykx9i9NwRM-pF-KpDDXtBnWHJx4';
const BASE = 'https://api.bitfifinance.com';
const DURATION_MS = Number(process.env.DURATION_MS || 720000);
const CONCURRENCY = Number(process.env.CONCURRENCY || 40);
const TARGET_PER_MIN = Number(process.env.TARGET_PER_MIN || 55);
const ADMIN_PER_MIN = Number(process.env.ADMIN_PER_MIN || 27);
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 10000);
const LOG_EVERY_MS = 15000;

function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
}
const SHARD = Number(arg('--shard', 0));
const nowIso = new Date().toISOString();

const paths = [
  '/me/account-deletion',
  '/me/balances',
  '/me/card-views',
  '/me/community',
  '/me/contracts',
  '/me/contracts/runtime',
  '/me/deposit-address',
  '/me/deposits?limit=50&offset=0',
  '/me/internal-transfers/contacts',
  '/me/internal-transfers?limit=50&offset=0',
  '/me/internal-transfers/recipient?username=BitFi',
  '/me/internal-transfers/runtime',
  '/me/network/members?generation=1&filter=all&limit=10&offset=0',
  '/me/network/members/search?q=BitFi',
  '/me/payment-runtime',
  '/me/profile',
  '/me/public-cards',
  '/me/push/config',
  '/me/rewards?limit=50&offset=0',
  '/me/salaries',
  '/me/scheduled-transfers',
  `/me/scheduled-transfers/capacity?at=${encodeURIComponent(nowIso)}`,
  '/me/security/mfa',
  '/me/security/passkeys',
  '/me/sessions',
  '/me/support/tickets?limit=50&offset=0',
  '/me/support/tickets/00000000-0000-4000-8000-000000000000',
  '/me/telegram',
  '/me/telegram/miniapp-link',
  '/me/transactions?limit=50&offset=0',
  '/me/withdrawal-options',
  '/me/withdrawals?limit=50&offset=0',
  '/me/wrapped/2026',
  '/me/network?period=all',
  '/me/commissions',
  '/public/landing-stats',
  '/public/passkeys',
  '/admin/internal-transfers',
  '/admin/me',
];

const routes = paths.map((p) => {
  const isAdmin = p.startsWith('/admin/');
  const isPublic = p.startsWith('/public/');
  const perMin = isAdmin ? ADMIN_PER_MIN : TARGET_PER_MIN;
  return {
    path: p,
    auth: !isPublic || p.startsWith('/admin/'),
    baseInterval: 60000 / perMin,
    nextDue: 0,
    pausedUntil: 0,
    backoffMs: 0,
    sent: 0,
    ok: 0,
    c429: 0,
    c4xx: 0,
    c5xx: 0,
    cErr: 0,
    lastStatus: 0,
    lastMs: 0,
  };
});

// Each shard starts at a different route offset (and phase).
const offset = (SHARD * Math.floor(routes.length / 4)) % routes.length;
const ordered = routes.slice(offset).concat(routes.slice(0, offset));

const totals = {
  sent: 0, ok: 0, c429: 0, c4xx: 0, c5xx: 0, cErr: 0, timeouts: 0,
  statuses: {},
};
let win = { sent: 0, ok: 0, c429: 0, c4xx: 0, c5xx: 0, cErr: 0 };
const start = Date.now();
let inFlight = 0;
let samples5xx = 0;

function log(msg) {
  console.log(`[${new Date().toISOString()}] shard=${SHARD} ${msg}`);
}

function parseRetryMs(res) {
  const ra = res.headers.get('retry-after');
  if (ra) {
    const n = Number(ra);
    if (Number.isFinite(n) && n >= 0) return Math.min(n * 1000, 90000);
    const d = Date.parse(ra);
    if (Number.isFinite(d)) return Math.max(0, Math.min(d - Date.now(), 90000));
  }
  const xr = res.headers.get('x-ratelimit-reset');
  if (xr) {
    const n = Number(xr);
    if (Number.isFinite(n) && n >= 0) {
      if (n > 1e9) return Math.max(0, Math.min(n * 1000 - Date.now(), 90000));
      return Math.min(n * 1000, 90000);
    }
  }
  return -1;
}

async function hit(route) {
  inFlight++;
  totals.sent++;
  win.sent++;
  route.sent++;
  const t0 = Date.now();
  const headers = {
    Accept: 'application/json, text/plain, */*',
    'Cache-Control': 'no-cache',
    Pragma: 'no-cache',
    Origin: 'https://bitfifinance.com',
    Referer: route.path.startsWith('/admin/') ? 'https://bitfifinance.com/admin' : 'https://bitfifinance.com/',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  };
  if (route.auth) headers.Authorization = `Bearer ${TOKEN}`;
  try {
    const res = await fetch(BASE + route.path, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const status = res.status;
    route.lastStatus = status;
    totals.statuses[status] = (totals.statuses[status] || 0) + 1;
    if (status === 429) {
      route.c429++; win.c429++; totals.c429++;
      let wait = parseRetryMs(res);
      if (wait < 0) wait = route.backoffMs ? Math.min(route.backoffMs * 2, 60000) : 5000;
      route.backoffMs = wait;
      route.pausedUntil = Date.now() + wait + 250 + Math.random() * 500;
      await res.arrayBuffer().catch(() => {});
    } else {
      route.backoffMs = 0;
      if (status >= 500) {
        route.c5xx++; win.c5xx++; totals.c5xx++;
        const txt = await res.text().catch(() => '');
        if (samples5xx < 12) {
          samples5xx++;
          log(`5xx route=${route.path} status=${status} ms=${Date.now() - t0} cf-ray=${res.headers.get('cf-ray') || ''} body=${txt.replace(/\s+/g, ' ').slice(0, 160)}`);
        }
      } else if (status >= 400) {
        route.c4xx++; win.c4xx++; totals.c4xx++;
        await res.arrayBuffer().catch(() => {});
      } else {
        route.ok++; win.ok++; totals.ok++;
        await res.arrayBuffer().catch(() => {});
      }
    }
    route.lastMs = Date.now() - t0;
  } catch (e) {
    route.cErr++; win.cErr++; totals.cErr++;
    route.lastMs = Date.now() - t0;
    const isTimeout = e && (e.name === 'TimeoutError' || /timeout/i.test(String(e.message)));
    if (isTimeout) totals.timeouts++;
    const key = isTimeout ? 'timeout' : 'neterr';
    totals.statuses[key] = (totals.statuses[key] || 0) + 1;
  } finally {
    inFlight--;
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

for (const r of ordered) r.nextDue = start + Math.random() * r.baseInterval;

const tick = setInterval(() => {
  if (inFlight >= CONCURRENCY) return;
  const now = Date.now();
  const due = shuffle(ordered.filter((r) => now >= r.nextDue && now >= r.pausedUntil));
  for (const r of due) {
    if (inFlight >= CONCURRENCY) break;
    r.nextDue = now + r.baseInterval * (0.9 + Math.random() * 0.2);
    hit(r);
  }
}, 25);

function topStatuses() {
  return Object.entries(totals.statuses)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k, v]) => `${k}:${v}`)
    .join(',');
}

function statsLine() {
  const elapsed = Math.max(0.001, (Date.now() - start) / 1000);
  const rps = (totals.sent / elapsed).toFixed(2);
  const wrps = (win.sent / (LOG_EVERY_MS / 1000)).toFixed(2);
  const now = Date.now();
  const paused = ordered.filter((r) => now < r.pausedUntil).length;
  return `sent=${totals.sent} ok=${totals.ok} 429=${totals.c429} 4xx=${totals.c4xx} 5xx=${totals.c5xx} timeouts=${totals.timeouts} err=${totals.cErr} rps=${rps} win_rps=${wrps} paused=${paused}/${ordered.length} inflight=${inFlight} statuses={${topStatuses()}}`;
}

let done = false;
function finish(code) {
  if (done) return;
  done = true;
  clearInterval(tick);
  clearInterval(logTimer);
  clearTimeout(endTimer);
  log(`[final] ${statsLine()}`);
  const per = ordered.map((r) => `${r.path} sent=${r.sent} ok=${r.ok} 429=${r.c429} 4xx=${r.c4xx} 5xx=${r.c5xx} err=${r.cErr} last=${r.lastStatus}/${r.lastMs}ms`);
  console.log(`[final-routes] ${per.join(' | ')}`);
  process.exit(code);
}

const logTimer = setInterval(() => {
  log(statsLine());
  win = { sent: 0, ok: 0, c429: 0, c4xx: 0, c5xx: 0, cErr: 0 };
}, LOG_EVERY_MS);

const endTimer = setTimeout(() => finish(0), DURATION_MS);

process.on('SIGTERM', () => finish(0));
process.on('SIGINT', () => finish(0));

log(`[start] routes=${ordered.length} offset=${offset} concurrency=${CONCURRENCY} targetPerMin=${TARGET_PER_MIN} adminPerMin=${ADMIN_PER_MIN} durationMs=${DURATION_MS} timeoutMs=${TIMEOUT_MS}`);
log(`route order: ${ordered.map((r) => r.path).join(' ')}`);
