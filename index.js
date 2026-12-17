require('dotenv').config(); // Carrega variáveis se estiver rodando localmente
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

// --- CONFIGURAÇÕES SEGURAS ---
// O Render vai ler essas variáveis do painel "Environment".
// Pagamentos: somente InfinitePay (Checkout Integrado).
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Validação simples para evitar erros de inicialização
if (!supabaseUrl || !supabaseKey) {
    console.error("❌ ERRO CRÍTICO: Variáveis do Supabase faltando (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)!");
    process.exit(1);
}
if (!process.env.INFINITEPAY_HANDLE) {
    console.warn("⚠️ INFINITEPAY_HANDLE não configurada: o checkout responderá erro até ela ser definida.");
}
if (!process.env.BACKEND_URL) {
    console.warn("⚠️ BACKEND_URL não configurada: o webhook da InfinitePay precisa da URL pública deste backend.");
}

// --- INICIALIZAÇÃO DOS CLIENTES ---
const supabase = createClient(supabaseUrl, supabaseKey);

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());
app.use(cors());

// --- HEALTH CHECK (usado pelo Render para confirmar que o serviço está no ar) ---
app.get('/health', (req, res) => {
    res.status(200).json({
        ok: true,
        infinitepay: Boolean(process.env.INFINITEPAY_HANDLE),
        backend_url_configured: Boolean(process.env.BACKEND_URL),
    });
});

// --- ROTAS INFINITEPAY (Checkout Integrado) ---
require('./infinitepay-routes')(app, supabase);

app.listen(port, () => {
    console.log(`Servidor rodando na porta ${port}`);
});
