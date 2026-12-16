# Pagamentos InfinitePay no MenthorHub

Integração com o **Checkout Integrado** da InfinitePay: o cliente paga com Pix (taxa zero)
ou cartão em até 12x numa página segura da InfinitePay, e o acesso Premium é liberado
automaticamente no Supabase (tabela `loginmenthorhubai`), igual ao fluxo do Mercado Pago.

## Como funciona

1. O site chama `POST /infinitepay/checkout` com `{ email, name }`.
2. O backend cria o link em `https://api.checkout.infinitepay.io/links` e devolve `checkout_url`.
3. O cliente é redirecionado e paga na InfinitePay.
4. A InfinitePay chama `POST /infinitepay/webhook`.
5. O backend confirma em `/payment_check` (o webhook **não tem assinatura** — só libera com `paid: true`)
   e marca `is_paid = true` + gera o token `MENTHOR-...` para o e-mail do cliente.
6. Na página de retorno, o site pode consultar `GET /infinitepay/status/:order_nsu`.

## Passo a passo para ativar

1. **Na InfinitePay** (app ou Conta Web): Configurações do Checkout → ligue **Habilitar checkout integrado**.
2. Anote sua **handle** (InfiniteTag sem o `$`). Opcional: crie uma **API Key** (`inchk_...`)
   se quiser desconto no Pix, validade do link ou parcelas com taxa assumida.
3. **No Render** (Environment do serviço), adicione as variáveis de `.env.example`:
   `INFINITEPAY_HANDLE`, `BACKEND_URL` (URL pública do backend), `SITE_URL`,
   `PREMIUM_PRICE_CENTS` (1990 = R$ 19,90) e, se criou, `INFINITEPAY_API_KEY`.
4. **No Supabase** (SQL Editor), crie a tabela de pedidos (recomendado):

   ```sql
   create table if not exists infinitepay_orders (
     order_nsu text primary key,
     email text not null,
     name text,
     amount_cents integer not null,
     status text not null default 'pending',
     checkout_url text,
     details jsonb,
     paid_at timestamptz,
     created_at timestamptz not null default now()
   );
   ```

   Sem a tabela, o backend usa memória temporária (pedidos se perdem em restart).
5. **No site**: use `frontend/InfinitePayCheckout.tsx` (botão + página de retorno
   `/pagamento-concluido`) com `VITE_BACKEND_URL` apontando para o backend.
6. **Teste real**: a InfinitePay não tem sandbox. Faça uma compra de R$ 1,00
   (temporariamente `PREMIUM_PRICE_CENTS=100`), pague no Pix e confira se o
   `is_paid` virou `true` no Supabase. Depois volte o preço.

## Arquivos

- `infinitepay.js` — cliente da API (criar link + confirmar pagamento)
- `infinitepay-routes.js` — rotas `/infinitepay/checkout`, `/infinitepay/webhook`, `/infinitepay/status/:order_nsu`
- `frontend/InfinitePayCheckout.tsx` — botão de pagamento e página de retorno (React/Vite)
- `test-infinitepay.js` — teste local com API simulada: `node test-infinitepay.js`

## Observações

- O Mercado Pago continua funcionando em paralelo; nada foi removido.
- Estorno, recorrência e split não existem na API do Checkout Integrado.
- A API Key nunca vai para o frontend — só nas variáveis do servidor.
