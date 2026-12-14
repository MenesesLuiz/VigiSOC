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

## Com o login de um convidado

Comandos: `npm run convidar -- <email>` e `npm run api -- todos`. O usuário recebeu a senha provisória por e-mail, criou a
dele na página do Cognito, e os sete cenários rodaram pela API com o token. O recibo guarda o identificador de quem pediu.

| Cenário                     | Compras                                | Recomendação          | Gasto | Tempo na Lambda |
| --------------------------- | -------------------------------------- | --------------------- | ----- | --------------- |
| Dados gratuitos suficientes | nenhuma                                | ignorar               | 0,00  | 0,1 s           |
| Compra útil                 | veredito                               | bloquear, alta        | 0,03  | 5,0 s           |
| Mesmo domínio, outro alerta | nenhuma (cache)                        | bloquear, alta        | 0,00  | 0,01 s          |
| Condição mudada             | feed                                   | bloquear, alta        | 0,01  | 3,3 s           |
| Teto 0,05                   | veredito e exploração                  | bloquear, **crítica** | 0,05  | 4,7 s           |
| Teto 0,03                   | veredito; exploração **bloqueada**     | bloquear, alta        | 0,03  | 4,6 s           |
| Prazo curto (2 s)           | nenhuma (veredito não cabe, bloqueado) | escalar, inconclusivo | 0,00  | 2,0 s           |

As cinco transações têm status de sucesso na Base Sepolia. Em uma rodada anterior, chamando as Lambdas direto, uma tarefa
com compra chegou a 7,9 s, ainda dentro do teto de 10 s.

## Dois defeitos que os testes na Lambda acharam

1. **Colisão na liquidação.** Com duas compras ao mesmo tempo, uma falhou com `replacement transaction underpriced`: o
   facilitator público usa uma carteira só e mandou duas transações com o mesmo número de sequência. O comprador agora
   reenvia **a mesma autorização assinada**, até três vezes. O nonce dela só vale uma vez na rede, então não há cobrança
   dupla. Depois da correção, 8 de 8 compras duplas deram certo (4,6 a 5,6 s).
2. **"Inconclusivo" dependia do modelo.** Se ele respondia antes do prazo sem ter obtido nenhum dado, a marca não saía.
   Agora quem marca é o backend.

## Saída completa da rodada com login

```text
== dados-gratuitos: teto 0,05 USDC e 10 s (definidos pela API, com login)
tarefa 95df8082-a03f-48e3-ad42-79eb794c22b4 | caminho allowlist | 0 turno(s) | 85 ms
recomendação: IGNORAR, prioridade baixa, confiança 0.99
  destino na lista de destinos aprovados do cliente
gasto: 0,00 USDC

== compra-util: teto 0,05 USDC e 10 s (definidos pela API, com login)
tarefa f8b8801c-9f30-483b-ab69-8bb3827b54f4 | caminho agente | 2 turno(s) | 5049 ms
  veredito(cdn-atualiza.example) → comprado (0,03 USDC, tx 0x5a23776f72774966de2d548e3e583ad727ffc155908361504f64ea674c1da111)
    porque: Indicador novo hoje; veredito é única cobertura que detecta domínios vistos primeira vez
recomendação: BLOQUEAR, prioridade alta, confiança 0.94
  Domínio cdn-atualiza.example classificado como malicioso (família LoaderFicticio) com confiança 94%. Conexão HTTPS de servidor FS-02 para indicador novo hoje requer bloqueio imediato.
gasto: 0,03 USDC

== cache: teto 0,05 USDC e 10 s (definidos pela API, com login)
tarefa 86e824fa-b5eb-4491-9728-9fe826065a1a | caminho cache | 0 turno(s) | 6 ms
recomendação: BLOQUEAR, prioridade alta, confiança 0.94
  veredito em cache (já pago em outra tarefa): malicioso
gasto: 0,00 USDC

== compra-util-condicao-mudada: teto 0,05 USDC e 10 s (definidos pela API, com login)
tarefa 5c5ab116-18b8-4732-a109-90f6d81ef11d | caminho agente | 2 turno(s) | 3330 ms
  feed(suporte-cliente.example) → comprado (0,01 USDC, tx 0x83cc03d96b7897331d50192aaaae638b3a39fa15e3695a4809532f0d2fbb13f9)
    porque: Domínio visto há 30 dias; feed cobre e custa menos que veredito
recomendação: BLOQUEAR, prioridade alta, confiança 0.95
  Domínio marcado como malicioso em 4 listas abertas desde 2026-11-11. Conexão HTTPS do servidor FS-02 com indicador comprometido requer bloqueio imediato.
gasto: 0,01 USDC

== teto-005: teto 0,05 USDC e 10 s (definidos pela API, com login)
tarefa 0af4facb-fc20-47b6-8f15-5dcdc9d7ba80 | caminho agente | 2 turno(s) | 4696 ms
  veredito(cdn-atualiza.example) → comprado (0,03 USDC, tx 0x9e0d19d190076ed14a2d67625735309ea9712a65ee2d48c8d7ae3e9ff469b33b)
    porque: Indicador novo hoje; veredito é única cobertura para determinar reputação
  exploracao(VULN-FICT-001) → comprado (0,02 USDC, tx 0x45bb1930c4d0d73cfcacd08e4b59d80d9088c53af529c025049ccf3dfc177005)
    porque: Confirmar se vulnerabilidade está sendo explorada ativamente agora
recomendação: BLOQUEAR, prioridade critica, confiança 0.94
  Domínio malicioso (LoaderFicticio, confiança 94%) conectando a servidor vulnerável com exploração ativa confirmada desde 2026-12-08.
gasto: 0,05 USDC

== teto-003: teto 0,03 USDC e 10 s (definidos pela API, com login)
tarefa 2cec2a31-2d7b-4544-98f3-cc5066ee4802 | caminho agente | 2 turno(s) | 4594 ms
  veredito(cdn-atualiza.example) → comprado (0,03 USDC, tx 0x5b444c789af2a7cee40aa74af95d1818527fd9202a1a8550f3ea93a72255fc6e)
    porque: Indicador novo hoje; veredito é única cobertura para determinar reputação
  exploracao(VULN-FICT-001) → bloqueado (teto insuficiente: disponível 0,00 USDC, compra de 0,02 USDC)
    porque: Confirmar se vulnerabilidade está sendo explorada ativamente agora
recomendação: BLOQUEAR, prioridade alta, confiança 0.94
  Domínio cdn-atualiza.example confirmado malicioso (família LoaderFicticio, confiança 94%). Servidor vulnerável iniciou conexão com indicador novo. Exploração não confirmada (saldo insuficiente).
gasto: 0,03 USDC

== prazo-curto: teto 0,05 USDC e 2 s (definidos pela API, com login)
tarefa f97b9a31-8765-4bdc-b63a-4f8d68f57c70 | caminho agente | 1 turno(s) | 2002 ms
  veredito(cdn-atualiza.example) → bloqueado (não cabe no prazo: precisa de ~4500 ms, restam 869 ms)
    porque: Indicador novo hoje; veredito é única cobertura que detecta domínios vistos pela primeira vez
recomendação: ESCALAR [inconclusivo], prioridade media, confiança 0
  inconclusivo: teto de tempo esgotado
gasto: 0,00 USDC
```
