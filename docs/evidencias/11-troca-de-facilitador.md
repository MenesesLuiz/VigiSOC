# Evidência 11: troca do facilitador para a PayAI

Data: 2026-12-15.

## O que aconteceu

Todas as compras passaram a falhar com `invalid_exact_evm_transaction_failed, execution reverted`, inclusive pelo cliente
simples (`npm run primeira-compra`), que não usa o código do agente.

- A carteira que o facilitador público `https://x402.org/facilitator` usa para enviar as transações
  (`0xd407e409E34E0b9afb99EcCeb609bDbcD5e7f1bf`) estava com 0,0000004 ETH: sem gás para liquidar.
- A mesma `transferWithAuthorization`, simulada direto no contrato do USDC com `eth_call`, passava: a assinatura do
  buyer pelo KMS estava certa, e o saldo também (34,54 USDC de teste).
- Nenhum valor foi cobrado: sem liquidação, a reserva voltou ao saldo e o agente escalou como inconclusivo.

## A troca

O enunciado permite facilitador externo. A PayAI (`https://facilitator.payai.network`) anuncia `exact` no x402 v2 para
`eip155:84532` e tem várias carteiras com ETH. A troca foi uma linha: `facilitatorUrl` no `cdk.json`, seguida de deploy
manual. Nada no buyer mudou: ele não fala com o facilitador, só o seller.

1. Teste local, com o seller em `localhost` apontando para a PayAI: compra liquidada,
   [0xafc8…fe16](https://sepolia.basescan.org/tx/0xafc8636c60aa87004f8a10211ea285345ea20b7170dc26fe871698ba82a9fe16).
2. Na AWS, depois do deploy: `npm run primeira-compra` liquidado,
   [0x2959…bd5d](https://sepolia.basescan.org/tx/0x295938b99acd03f609f35b93fd3b30e658522f121c97cec5e04ed6472175bd5d).

## Os sete cenários de novo, pela API com login (`npm run api -- todos`)

| Cenário         | Teto        | Compras                                | Recomendação          | Gasto |
| --------------- | ----------- | -------------------------------------- | --------------------- | ----: |
| Dados gratuitos | 0,05 e 10 s | nenhuma (allowlist)                    | Ignorar, baixa        |  0,00 |
| Compra útil     | 0,05 e 10 s | veredito                               | Bloquear, alta        |  0,03 |
| Cache           | 0,05 e 10 s | nenhuma (veredito já pago)             | Bloquear, alta        |  0,00 |
| Condição mudada | 0,05 e 10 s | feed                                   | Bloquear, alta        |  0,01 |
| Teto 0,05       | 0,05 e 10 s | veredito e exploração                  | Bloquear, crítica     |  0,05 |
| Teto 0,03       | 0,03 e 10 s | veredito; exploração bloqueada no teto | Escalar, alta         |  0,03 |
| Prazo curto     | 0,05 e 2 s  | nenhuma (veredito não cabe no prazo)   | Escalar, inconclusivo |  0,00 |

As cinco transações dos cenários tiveram `status 1` na Base Sepolia:
[0x5177…530c](https://sepolia.basescan.org/tx/0x5177ae5ba6200fdce774e23e09a60ac045718aa9589148da28cfa7a178ba530c),
[0xd83b…b77c](https://sepolia.basescan.org/tx/0xd83be41ed58cda7579aa66c32c9facfccbe7736789a9af95195b326c625ab77c),
[0x6143…b423](https://sepolia.basescan.org/tx/0x6143f437e83fa50e0d29be78bcd1c557f91f8b5107175880ab3930db88e4b423),
[0x7d21…0c18](https://sepolia.basescan.org/tx/0x7d21a1a6044f62132d9f21de72fa2278d9a9536ea61967d19658ef8445880c18) e
[0xfed9…1342](https://sepolia.basescan.org/tx/0xfed987360ad05fd8da4c4de3ff8ce8cd4ca77f3309b6c1434326507fb00d1342).

No teto 0,03, o agente escalou em vez de bloquear, como fez em rodadas anteriores. As duas respostas são aceitas: o que
o cenário exige é a compra de 0,02 barrada antes da assinatura, e ela foi.
