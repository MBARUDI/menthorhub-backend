# Pagamentos InfinitePay no MenthorHub

Integração com o **Checkout Integrado** da InfinitePay — o **único** meio de pagamento
do MenthorHub: o cliente paga com Pix (taxa zero) ou cartão em até 12x numa página
segura da InfinitePay, e o acesso Premium é liberado automaticamente no Supabase
(tabela `loginmenthorhubai`).

## Como funciona

1. O site chama `POST /infinitepay/checkout` com `{ email, name }`.
2. O backend cria o link em `https://api.checkout.infinitepay.io/links` e devolve `checkout_url`.
3. O cliente é redirecionado e paga na InfinitePay.
4. A InfinitePay chama `POST /infinitepay/webhook`.
5. O backend confirma em `/payment_check` (o webhook **não tem assinatura** — só libera com `paid: true`)
   e marca `is_paid = true` + gera o token `MENTHOR-...` para o e-mail do cliente.
6. Na página de retorno, o site consulta
   `GET /infinitepay/status/:order_nsu?transaction_nsu=...&slug=...`
   (a InfinitePay exige `transaction_nsu` e `slug` da redirect_url para confirmar).
7. `GET /health` confirma que o serviço está no ar (health check do Render).

## Passo a passo para ativar

1. **Na InfinitePay** (app ou Conta Web): Configurações do Checkout → ligue **Habilitar checkout integrado**.
2. Anote sua **handle** (InfiniteTag sem o `$`). Opcional: crie uma **API Key** (`inchk_...`)
   se quiser desconto no Pix, validade do link ou parcelas com taxa assumida.
3. **No Render**: New → Blueprint → conecte este repositório. O `render.yaml` cria o serviço
   com as variáveis; cole apenas `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`
   (e a `INFINITEPAY_API_KEY`, se criou uma). Confira `BACKEND_URL` com a URL real do serviço.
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
   (`PREMIUM_PRICE_CENTS=100`, já vem assim no `render.yaml`), pague no Pix e confira:
   página de retorno confirmando, pedido pago no Supabase e `is_paid = true` com token.
   Depois mude `PREMIUM_PRICE_CENTS` para `1990`.

## Arquivos

- `index.js` — servidor Express (Supabase + rotas InfinitePay + `/health`)
- `infinitepay.js` — cliente da API (criar link + confirmar pagamento)
- `infinitepay-routes.js` — rotas `/infinitepay/checkout`, `/infinitepay/webhook`, `/infinitepay/status/:order_nsu`
- `frontend/InfinitePayCheckout.tsx` — botão de pagamento e página de retorno (React/Vite)
- `render.yaml` — Blueprint do Render (serviço `menthorhub-api`)
- `test-infinitepay.js` — teste local com API simulada: `node test-infinitepay.js`

## Observações

- O Mercado Pago foi removido: não há mais rotas, variáveis nem dependência dele.
- Estorno, recorrência e split não existem na API do Checkout Integrado.
- A API Key nunca vai para o frontend — só nas variáveis do servidor.
