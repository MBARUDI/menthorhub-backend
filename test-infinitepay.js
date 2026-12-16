// Teste local da integração InfinitePay com API simulada (sem rede real).
process.env.INFINITEPAY_HANDLE = 'teste-handle';
process.env.BACKEND_URL = 'https://backend.exemplo.com';
process.env.SITE_URL = 'https://app.maximobrasil.imb.br';

const assert = require('assert');

// Simula a API da InfinitePay
global.fetch = async (url, opts) => {
  const body = JSON.parse(opts.body);
  if (url.endsWith('/links')) {
    assert.strictEqual(body.handle, 'teste-handle');
    assert.strictEqual(body.items[0].price, 1990);
    assert.ok(body.webhook_url.endsWith('/infinitepay/webhook'));
    return { ok: true, json: async () => ({ url: 'https://checkout.infinitepay.io/teste-123' }) };
  }
  if (url.endsWith('/payment_check')) {
    return { ok: true, json: async () => ({ paid: true, amount: 1990 }) };
  }
  throw new Error('URL inesperada: ' + url);
};

// Supabase simulado
const updates = [];
const supabase = {
  from(table) {
    return {
      insert: async () => ({ error: null }),
      select: () => ({ eq: () => ({ single: async () => ({ data: { is_paid: false }, error: null }) }) }),
      update: (vals) => ({ eq: async () => { updates.push({ table, vals }); return { error: null }; } }),
    };
  },
};

// Express simulado: captura as rotas registradas
const routes = {};
const app = {
  post: (path, handler) => { routes['POST ' + path] = handler; },
  get: (path, handler) => { routes['GET ' + path] = handler; },
};
require('./infinitepay-routes')(app, supabase);

function mockRes() {
  return {
    statusCode: 200, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; },
  };
}

(async () => {
  // 1) Criar checkout
  let res = mockRes();
  await routes['POST /infinitepay/checkout']({ body: { email: 'cliente@exemplo.com', name: 'Cliente' } }, res);
  assert.strictEqual(res.statusCode, 201);
  assert.ok(res.body.checkout_url.includes('infinitepay'));
  const orderNsu = res.body.order_nsu;
  console.log('✅ checkout criado:', orderNsu);

  // 2) Webhook libera o acesso
  res = mockRes();
  await routes['POST /infinitepay/webhook']({ body: { order_nsu: orderNsu, transaction_nsu: 'tx1' } }, res);
  await new Promise((r) => setTimeout(r, 50));
  const release = updates.find((u) => u.table === 'loginmenthorhubai');
  assert.ok(release && release.vals.is_paid === true && release.vals.token.startsWith('MENTHOR-'));
  console.log('✅ webhook liberou acesso com token:', release.vals.token);

  // 3) Status
  res = mockRes();
  await routes['GET /infinitepay/status/:orderNsu']({ params: { orderNsu } }, res);
  assert.strictEqual(res.body.paid, true);
  console.log('✅ status paid=true');

  console.log('TODOS OS TESTES PASSARAM');
})().catch((e) => { console.error('❌ FALHOU:', e); process.exit(1); });
