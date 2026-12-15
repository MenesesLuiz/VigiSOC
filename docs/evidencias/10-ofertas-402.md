# Evidência 10: ofertas HTTP 402 das três rotas na AWS

Data: 2026-12-15 (UTC). Seller publicado na AWS, chamado sem pagamento e sem login. O corpo do cabeçalho
`PAYMENT-REQUIRED` vem em base64; abaixo, decodificado e resumido.

| Rota                               | Resposta | `amount` | USDC |
| ---------------------------------- | -------- | -------: | ---: |
| `GET /feed-aberto/reputacao`       | 402      |    10000 | 0,01 |
| `POST /threat-intel/veredito`      | 402      |    30000 | 0,03 |
| `GET /vulnerabilidades/exploracao` | 402      |    20000 | 0,02 |

As três ofertas trazem os mesmos campos:

```json
{
  "x402Version": 2,
  "scheme": "exact",
  "network": "eip155:84532",
  "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  "payTo": "0x7ABe89533aA5c36d6E658fdd67960F3c4d3b0b58"
}
```

`asset` é o USDC da Base Sepolia, e `amount` usa 6 casas. O catálogo grátis (`GET /ofertas`) responde 200 com preço,
cobertura, atualização e tempo de resposta de cada rota.

Para refazer:

```bash
S=<SELLER_API_URL>
curl -si "$S/feed-aberto/reputacao?indicador=203.0.113.10" | grep -i payment-required | cut -d' ' -f2 | base64 -d
curl -si -X POST "$S/threat-intel/veredito" -H 'content-type: application/json' -d '{"indicador":"cdn-atualiza.example"}' | grep -i payment-required | cut -d' ' -f2 | base64 -d
curl -si "$S/vulnerabilidades/exploracao?cve=CVE-2026-0001" | grep -i payment-required | cut -d' ' -f2 | base64 -d
```
