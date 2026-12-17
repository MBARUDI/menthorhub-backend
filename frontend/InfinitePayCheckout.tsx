import React, { useState } from 'react';

// Botão de pagamento InfinitePay para o MenthorHub (React/Vite).
// Uso: <InfinitePayCheckout email={user.email} name={user.name} />
// Requer VITE_BACKEND_URL apontando para o backend (ex.: https://menthorhub-api.onrender.com)

const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || '';

export function InfinitePayCheckout({ email, name }: { email: string; name?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handlePay() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${BACKEND_URL}/infinitepay/checkout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name }),
      });
      const data = await res.json();
      if (!res.ok || !data.checkout_url) {
        throw new Error(data.error || 'Não foi possível iniciar o pagamento.');
      }
      localStorage.setItem('infinitepay_order_nsu', data.order_nsu);
      window.location.href = data.checkout_url; // vai para o checkout da InfinitePay
    } catch (e: any) {
      setError(e.message || 'Erro ao iniciar o pagamento.');
      setLoading(false);
    }
  }

  return (
    <div>
      <button onClick={handlePay} disabled={loading || !email}>
        {loading ? 'Gerando pagamento…' : 'Assinar Premium — Pix ou cartão'}
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

// Página de retorno (/pagamento-concluido): confirma o pagamento no backend.
export function PaymentReturn() {
  const [status, setStatus] = useState<'checking' | 'paid' | 'pending'>('checking');

  React.useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orderNsu = params.get('order_nsu') || localStorage.getItem('infinitepay_order_nsu');
    if (!orderNsu) { setStatus('pending'); return; }
    // A InfinitePay devolve transaction_nsu e slug na redirect_url;
    // o backend precisa dos dois para confirmar no /payment_check.
    const qs = new URLSearchParams();
    if (params.get('transaction_nsu')) qs.set('transaction_nsu', params.get('transaction_nsu')!);
    if (params.get('slug')) qs.set('slug', params.get('slug')!);
    fetch(`${BACKEND_URL}/infinitepay/status/${orderNsu}?${qs.toString()}`)
      .then((r) => r.json())
      .then((d) => setStatus(d.paid ? 'paid' : 'pending'))
      .catch(() => setStatus('pending'));
  }, []);

  if (status === 'checking') return <p>Confirmando seu pagamento…</p>;
  if (status === 'paid') return <p>Pagamento confirmado! Seu acesso Premium foi liberado. 🎉</p>;
  return <p>Pagamento ainda não confirmado. Se você já pagou, aguarde alguns instantes e recarregue a página.</p>;
}
