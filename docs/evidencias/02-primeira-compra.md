# Evidência 02: primeira compra x402 na Base Sepolia

Data: 2026-12-11. Seller local (`npm run seller:local`, facilitator `https://x402.org/facilitator`)
e cliente simples (`npm run primeira-compra`) assinando pela carteira KMS do buyer.

## 1. Oferta HTTP 402 (sem pagamento)

```json
{
  "x402Version": 2,
  "error": "Payment required",
  "resource": {
    "url": "http://localhost:4021/feed-aberto/reputacao?indicador=203.0.113.10",
    "description": "Reputação agregada de listas abertas de IPs e domínios",
    "mimeType": "application/json"
  },
  "accepts": [
    {
      "scheme": "exact",
      "network": "eip155:84532",
      "amount": "10000",
      "asset": "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      "payTo": "0x7ABe89533aA5c36d6E658fdd67960F3c4d3b0b58",
      "maxTimeoutSeconds": 300,
      "extra": { "name": "USDC", "version": "2" }
    }
  ]
}
```

`amount` está em unidades de 6 casas: `10000` = 0,01 USDC.

## 2. Pagamento e dado entregue

```text
2) pago pela carteira 0x7d43A177BcdCBA00a37F8C2B66974a4cE281e2E6: HTTP 200
dado entregue: { indicador: '203.0.113.10', reputacao: 'desconhecida', ficticio: true }
liquidação: {
  success: true,
  payer: '0x7d43A177BcdCBA00a37F8C2B66974a4cE281e2E6',
  transaction: '0x4c429869c679d6776717239a694d19ed736b8bbf64af833b08d9000c3e2d34fc',
  network: 'eip155:84532'
}
```

## 3. Na rede

Transação: https://sepolia.basescan.org/tx/0x4c429869c679d6776717239a694d19ed736b8bbf64af833b08d9000c3e2d34fc

| Campo              | Valor                                                              |
| ------------------ | ------------------------------------------------------------------ |
| Status             | sucesso, bloco 70452722                                            |
| Transferência USDC | 0,01 de `0x7d43...e2E6` (buyer, KMS) para `0x7ABe...0b58` (seller) |
| Enviada por        | `0xd407...f1bf` (facilitator, que paga o gás)                      |
| Gás usado          | 102.828 (referência para a viabilidade na Base Mainnet)            |
| Saldos depois      | buyer 19,99 USDC · seller 0,01 USDC                                |

O buyer não precisa de ETH: ele só assina a autorização (EIP-3009) e o facilitator liquida.
