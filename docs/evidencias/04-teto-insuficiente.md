# Evidência 04: teto insuficiente (compra autorizada e compra bloqueada)

Data: 2026-12-11. Seller na AWS, extrato no DynamoDB, carteira no KMS, rede Base Sepolia.
Comando: `npm run cenario-teto` (mesmas duas compras com tetos de 0,05 e 0,03).

## Onde fica o teto

- O teto fica no item `CONFIG` da tabela do extrato e só muda pela CLI do operador (`npm run teto -- 0.03`)
  ou, na etapa 5, pela rota autenticada de opções avançadas. Nenhuma tool do agente recebe o teto.
- Ao abrir a tarefa, o teto é copiado para o orçamento dela. Mudar o teto depois não afeta tarefas abertas.
- A role que assina os pagamentos só escreve itens `TAREFA#*`. Ao tentar mudar o teto, ela recebe:

```text
AccessDeniedException - User: arn:aws:sts::<conta>:assumed-role/VigiSoc-BuyerWalletPaymentRole.../vigisoc-cli
is not authorized to perform: dynamodb:PutItem on resource: arn:aws:dynamodb:us-east-1:<conta>:table/VigiSoc-Extrato...
```

## Resultado

```text
== tarefa 81be48cf-2bf8-40fc-8eb6-0297c999d80a: teto 0,05 USDC (definido pela CLI, fora do chat)
POST /threat-intel/veredito: comprado (0,03 USDC, tx 0x48e5abd7d5e5a57a18567d99ff1d338ab5b1863501dfb70d333889a230b4131b)
GET /vulnerabilidades/exploracao: comprado (0,02 USDC, tx 0x8f0e748f83952985e1f75bb5e7b0743a099505a248cef20a87a2f6843040fc3f)

== tarefa 69f240c0-d907-4e17-8ec6-e849ef6bb8c5: teto 0,03 USDC (definido pela CLI, fora do chat)
POST /threat-intel/veredito: comprado (0,03 USDC, tx 0x4387cdd846c882cb67df5124fe8a5c24d8ab866e572af6a9c55e4e8311100e03)
GET /vulnerabilidades/exploracao: bloqueado (teto insuficiente: disponível 0,00 USDC, compra de 0,02 USDC)
```

A compra de 0,02 foi bloqueada na reserva: nenhuma requisição ao seller, nenhum 402 e nenhuma assinatura.

## Extrato da tarefa de 0,03 (DynamoDB)

| Evento     | Rota                             | Valor | Detalhe                                                  |
| ---------- | -------------------------------- | ----- | -------------------------------------------------------- |
| reservado  | POST /threat-intel/veredito      | 0,03  | antes do 402                                             |
| confirmado |                                  | 0,03  | tx `0x4387cd...0e03`                                     |
| bloqueado  | GET /vulnerabilidades/exploracao | 0,02  | teto insuficiente: disponível 0,00 USDC                  |
| orçamento  |                                  |       | teto 0,03 · disponível 0 · reservas 0 · confirmados 0,03 |

## Falha do facilitator na primeira rodada

Na primeira execução, a liquidação do veredito falhou do lado do facilitator de teste (o seller devolveu um
novo 402 em vez do dado). O comprador liberou a reserva e a tarefa seguiu com o saldo devolvido. Desde então, o
motivo dado pelo seller vai para o extrato.
