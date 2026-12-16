// Integração InfinitePay — Checkout Integrado
// Docs: https://www.infinitepay.io/checkout-documentacao
// Base atual: https://api.checkout.infinitepay.io  (endpoints /links e /payment_check)

const BASE_URL = process.env.INFINITEPAY_BASE_URL || 'https://api.checkout.infinitepay.io';

function getConfig() {
  const handle = process.env.INFINITEPAY_HANDLE; // InfiniteTag sem o "$"
  const apiKey = process.env.INFINITEPAY_API_KEY || null; // opcional (inchk_...)
  if (!handle) {
    throw new Error('INFINITEPAY_HANDLE não configurado (sua InfiniteTag sem o $).');
  }
  return { handle, apiKey };
}

function headers(apiKey) {
  const h = { 'Content-Type': 'application/json' };
  if (apiKey) h['X-Api-Key'] = apiKey;
  return h;
}

/**
 * Cria um link de pagamento do Checkout Integrado.
 * @param {object} opts
 * @param {string} opts.orderNsu      Identificador do pedido no seu sistema
 * @param {Array}  opts.items         [{ description, price (centavos), quantity }]
 * @param {string} opts.redirectUrl   Para onde o cliente volta após pagar
 * @param {string} opts.webhookUrl    URL pública que recebe o webhook
 * @param {object} [opts.customer]    { name, email, phone_number }
 * @param {object} [opts.options]     options do link (exige API Key)
 * @returns {Promise<{url:string, raw:object}>}
 */
async function createCheckoutLink({ orderNsu, items, redirectUrl, webhookUrl, customer, options }) {
  const { handle, apiKey } = getConfig();
  const body = {
    handle,
    order_nsu: orderNsu,
    items,
    redirect_url: redirectUrl,
    webhook_url: webhookUrl,
  };
  if (customer) body.customer = customer;
  if (options) body.options = options;

  const response = await fetch(`${BASE_URL}/links`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data?.message || data?.error || `Erro ${response.status} ao criar link InfinitePay`;
    throw new Error(msg);
  }
  const url = data.url || data.link || data.checkout_url;
  if (!url) throw new Error('Resposta da InfinitePay sem URL de checkout.');
  return { url, raw: data };
}

/**
 * Confirma se um pagamento foi realmente pago.
 * O webhook da InfinitePay NÃO tem assinatura: libere o acesso
 * somente quando esta consulta responder paid: true.
 */
async function checkPayment({ orderNsu, transactionNsu, slug }) {
  const { handle, apiKey } = getConfig();
  const body = { handle, order_nsu: orderNsu };
  if (transactionNsu) body.transaction_nsu = transactionNsu;
  if (slug) body.slug = slug;

  const response = await fetch(`${BASE_URL}/payment_check`, {
    method: 'POST',
    headers: headers(apiKey),
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const msg = data?.message || data?.error || `Erro ${response.status} no payment_check`;
    throw new Error(msg);
  }
  return data; // contém paid: boolean e detalhes da transação
}

module.exports = { createCheckoutLink, checkPayment };
