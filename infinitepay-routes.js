// Rotas InfinitePay para o MenthorHub
// Uso no index.js:  require('./infinitepay-routes')(app, supabase);
const crypto = require('crypto');
const { createCheckoutLink, checkPayment } = require('./infinitepay');

// Pedidos em memória (reserva caso a tabela infinitepay_orders ainda não exista)
const memoryOrders = new Map();

const PREMIUM_PRICE_CENTS = Number(process.env.PREMIUM_PRICE_CENTS || 1990); // R$ 19,90
const PREMIUM_DESCRIPTION = process.env.PREMIUM_DESCRIPTION || 'Acesso Premium MenthorHub';
const SITE_URL = (process.env.SITE_URL || 'https://app.maximobrasil.imb.br').replace(/\/$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || '').replace(/\/$/, ''); // ex.: https://menthorhub-api.onrender.com

async function saveOrder(supabase, order) {
  memoryOrders.set(order.order_nsu, order);
  try {
    const { error } = await supabase.from('infinitepay_orders').insert({
      order_nsu: order.order_nsu,
      email: order.email,
      name: order.name,
      amount_cents: order.amount_cents,
      status: 'pending',
      checkout_url: order.checkout_url,
    });
    if (error) console.warn('⚠️ Não foi possível salvar pedido no Supabase (tabela infinitepay_orders existe?):', error.message);
  } catch (e) {
    console.warn('⚠️ Erro ao salvar pedido no Supabase:', e.message);
  }
}

async function findOrder(supabase, orderNsu) {
  if (memoryOrders.has(orderNsu)) return memoryOrders.get(orderNsu);
  try {
    const { data } = await supabase
      .from('infinitepay_orders')
      .select('*')
      .eq('order_nsu', orderNsu)
      .single();
    return data || null;
  } catch {
    return null;
  }
}

async function markOrderPaid(supabase, orderNsu, details) {
  const mem = memoryOrders.get(orderNsu);
  if (mem) mem.status = 'paid';
  try {
    await supabase
      .from('infinitepay_orders')
      .update({ status: 'paid', paid_at: new Date().toISOString(), details })
      .eq('order_nsu', orderNsu);
  } catch { /* tabela opcional */ }
}

// Libera o acesso Premium no Supabase (idempotente: não libera duas vezes)
async function releaseAccess(supabase, email) {
  const { data: userData, error: userError } = await supabase
    .from('loginmenthorhubai')
    .select('is_paid')
    .eq('email', email)
    .single();

  if (userError && userError.code !== 'PGRST116') {
    throw new Error(`Erro ao consultar usuário: ${userError.message}`);
  }
  if (userData?.is_paid) {
    console.log(`-> Acesso de ${email} já liberado anteriormente. Ignorando.`);
    return false;
  }

  const novoToken = 'MENTHOR-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const { error: updateError } = await supabase
    .from('loginmenthorhubai')
    .update({ is_paid: true, token: novoToken })
    .eq('email', email);

  if (updateError) throw new Error(`Erro ao liberar acesso no Supabase: ${updateError.message}`);
  console.log(`🎉 Acesso Premium liberado para ${email} via InfinitePay!`);
  return true;
}

module.exports = function registerInfinitePayRoutes(app, supabase) {
  // 1) Cria o checkout e devolve a URL para o frontend redirecionar
  app.post('/infinitepay/checkout', async (req, res) => {
    const { email, name } = req.body || {};
    if (!email) return res.status(400).json({ error: 'O e-mail do pagador é obrigatório.' });
    if (!BACKEND_URL) return res.status(500).json({ error: 'BACKEND_URL não configurada no servidor.' });

    const orderNsu = 'MH-' + Date.now() + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();

    try {
      const { url } = await createCheckoutLink({
        orderNsu,
        items: [{ description: PREMIUM_DESCRIPTION, price: PREMIUM_PRICE_CENTS, quantity: 1 }],
        redirectUrl: `${SITE_URL}/pagamento-concluido`,
        webhookUrl: `${BACKEND_URL}/infinitepay/webhook`,
        customer: { name: name || 'Cliente', email },
      });

      await saveOrder(supabase, {
        order_nsu: orderNsu,
        email,
        name: name || 'Cliente',
        amount_cents: PREMIUM_PRICE_CENTS,
        checkout_url: url,
      });

      return res.status(201).json({ order_nsu: orderNsu, checkout_url: url });
    } catch (error) {
      console.error('❌ Erro ao criar checkout InfinitePay:', error.message);
      return res.status(502).json({ error: 'Não foi possível criar o checkout. Tente novamente.' });
    }
  });

  // 2) Webhook da InfinitePay (sem assinatura → confirmar via payment_check)
  app.post('/infinitepay/webhook', async (req, res) => {
    res.status(200).send('OK'); // responde rápido; processa em seguida
    const payload = req.body || {};
    const orderNsu = payload.order_nsu;
    if (!orderNsu) return;

    try {
      const check = await checkPayment({
        orderNsu,
        transactionNsu: payload.transaction_nsu,
        slug: payload.slug || payload.invoice_slug,
      });

      if (!check.paid) {
        console.log(`-> InfinitePay: pedido ${orderNsu} ainda não pago.`);
        return;
      }

      const order = await findOrder(supabase, orderNsu);
      const email = order?.email || payload.customer?.email || payload.email;
      if (!email) {
        console.warn(`⚠️ InfinitePay: pedido ${orderNsu} pago, mas sem e-mail para liberar acesso.`);
        return;
      }

      await markOrderPaid(supabase, orderNsu, check);
      await releaseAccess(supabase, email);
    } catch (error) {
      console.error('❌ Erro no webhook InfinitePay:', error.message);
    }
  });

  // 3) Status para o frontend consultar após o retorno (redirect)
  // A InfinitePay exige transaction_nsu e slug (chegam na redirect_url);
  // só o order_nsu não basta para o /payment_check.
  app.get('/infinitepay/status/:orderNsu', async (req, res) => {
    const { orderNsu } = req.params;
    const { transaction_nsu: transactionNsu, slug } = req.query || {};
    try {
      const check = await checkPayment({ orderNsu, transactionNsu, slug });
      if (check.paid) {
        const order = await findOrder(supabase, orderNsu);
        if (order?.email) {
          await markOrderPaid(supabase, orderNsu, check);
          await releaseAccess(supabase, order.email);
        }
      }
      return res.status(200).json({ order_nsu: orderNsu, paid: Boolean(check.paid) });
    } catch (error) {
      console.error('❌ Erro no status InfinitePay:', error.message);
      return res.status(502).json({ error: 'Não foi possível confirmar o pagamento agora.' });
    }
  });
};
