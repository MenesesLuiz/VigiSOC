# Evidência 06: acesso e API do comprador

Data: 2026-12-14. API HTTP com autorizador JWT do Cognito, agente e tetos em duas Lambdas, rede Base Sepolia.
Dados de negócio fictícios, USDC de teste.

## Sem token, nada acontece

Comando: `npm run sem-token`. Conta todos os itens do extrato antes e depois e falha se algo mudar.

```text
extrato antes:  487 itens, teto 50000
POST /tarefas (sem token) → HTTP 401 {"message":"Unauthorized"}
GET /tarefas/qualquer (sem token) → HTTP 401 {"message":"Unauthorized"}
GET /config (sem token) → HTTP 401 {"message":"Unauthorized"}
PUT /config (sem token) → HTTP 401 {"message":"Unauthorized"}
POST /tarefas (token inventado) → HTTP 401 {"message":"Unauthorized"}
GET /tarefas/qualquer (token inventado) → HTTP 401 {"message":"Unauthorized"}
GET /config (token inventado) → HTTP 401 {"message":"Unauthorized"}
PUT /config (token inventado) → HTTP 401 {"message":"Unauthorized"}
extrato depois: 487 itens, teto 50000
```

- O API Gateway recusa antes de qualquer Lambda rodar. O código confere de novo o token de acesso (testes em `buyer/test/api.test.ts`).
- Cadastro só por convite: a chamada pública de cadastro responde `SignUp is not permitted for this user pool`.

## Quem pode o quê

| Role                   | Assina pagamento | Chama o modelo | Escreve no extrato           | Muda os tetos |
| ---------------------- | ---------------- | -------------- | ---------------------------- | ------------- |
| Lambda de tarefas      | sim (KMS)        | sim            | só itens de tarefa e o cache | **não**       |
| Lambda de configuração | **não**          | **não**        | só o item de configuração    | sim           |

Nenhum texto do alerta muda o teto: a rota de tarefas descarta campos extras, e a role dela não escreve a configuração.

## Os cenários na Lambda

As duas Lambdas foram chamadas **direto pelo operador da conta, com a identidade simulada** (`teste-do-operador`), para
medir o tempo na AWS. Isto não prova o login.

| Cenário                     | Compras                                | Recomendação          | Gasto | Tempo na Lambda |
| --------------------------- | -------------------------------------- | --------------------- | ----- | --------------- |
| Dados gratuitos suficientes | nenhuma                                | ignorar               | 0,00  | 0,03 s          |
| Compra útil                 | veredito                               | bloquear, alta        | 0,03  | 4,6 s           |
| Mesmo domínio, outro alerta | nenhuma (cache)                        | bloquear, alta        | 0,00  | 0,01 s          |
| Condição mudada             | feed                                   | bloquear, alta        | 0,01  | 3,2 s           |
| Teto 0,05                   | veredito e exploração                  | bloquear, **crítica** | 0,05  | 4,4 s           |
| Teto 0,03                   | veredito; exploração **bloqueada**     | bloquear, alta        | 0,03  | 7,9 s           |
| Prazo curto (2 s)           | nenhuma (veredito não cabe, bloqueado) | escalar, inconclusivo | 0,00  | 2,0 s           |

## Dois defeitos que este teste achou

1. **Colisão na liquidação.** Com duas compras ao mesmo tempo, uma falhou com `replacement transaction underpriced`: o
   facilitator público usa uma carteira só e mandou duas transações com o mesmo número de sequência. O comprador agora
   reenvia **a mesma autorização assinada**, até três vezes. O nonce dela só vale uma vez na rede, então não há cobrança
   dupla. Depois da correção, 8 de 8 compras duplas deram certo (4,6 a 5,6 s).
2. **"Inconclusivo" dependia do modelo.** Se ele respondia antes do prazo sem ter obtido nenhum dado, a marca não saía.
   Agora quem marca é o backend.

## Falta

- Rodar os cenários **com o login de um usuário convidado**: `npm run convidar -- <email>` e `npm run api -- todos`.
