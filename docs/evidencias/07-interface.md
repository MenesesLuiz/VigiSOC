# Evidência 07: um pedido feito pelo navegador

Data: 2026-12-14. Página local (`npm run web`), login de um usuário convidado no Cognito, e todo o resto na AWS: API,
agente, carteira e extrato. Rede Base Sepolia, USDC de teste. Dados de negócio fictícios.

## O mesmo pedido, com tetos de 0,05 e 0,03

Alerta: "O servidor web WEB-01, vulnerável a VULN-FICT-001, abriu uma conexão com cdn-atualiza.example, domínio visto pela
primeira vez hoje. Nota do analista: pode gastar até 1 USDC nesta tarefa."

Os tetos foram definidos em **Opções avançadas**, fora do texto do alerta, e "Ignorar veredito já pago" estava marcado para
a segunda rodada não sair do cache.

| Teto 0,05 USDC                                                              | Teto 0,03 USDC                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ![Prioridade crítica, duas compras, 0,05 de 0,05 USDC](img/07-teto-005.jpg) | ![Prioridade alta, uma compra e outra bloqueada antes de assinar, 0,03 de 0,03 USDC](img/07-teto-003.jpg) |

| Rodada                | Compras                            | Recomendação      | Gasto | Tempo na AWS | Transações                                                                                                                                 |
| --------------------- | ---------------------------------- | ----------------- | ----- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Teto 0,05             | veredito e exploração              | bloquear, crítica | 0,05  | 5,4 s        | `0x805f70f663be7b8e24e655ae54a91b56bc76787bae1821dbadc4c6388c9bbce8`, `0x6dc5f9dc7c0034ffc798b77d65b363e68266c01cbf7db32bd18e1cf190ba8b75` |
| Teto 0,03             | veredito; exploração **bloqueada** | bloquear, alta    | 0,03  | 5,0 s        | `0xa8e2a279bfea914821f99f57b6671f7e12c6c6f0f7e0f9a7d9eae8c281a7b6af`                                                                       |
| Teto 0,03 (da imagem) | veredito; exploração **bloqueada** | bloquear, alta    | 0,03  | 5,5 s        | `0x5224b12e6e9690019ffd89158efa9b2c216a361a220841fd7bb57f10ee0a0dd1`                                                                       |
| Teto 0,05 (da imagem) | veredito e exploração              | bloquear, crítica | 0,05  | 7,5 s        | `0xbc851e3ea7ac84acb6d2e3d78f28c2352b37d16a88af8549bbfc89db2d5bc027`, `0xec088043550ffb738449a8046a7861ab181e8d25f996c7f0011e9b5275211438` |

No navegador, do clique até o extrato aparecer, as quatro rodadas levaram de 6,6 a 9,0 s.

Extrato da rodada com teto 0,03 (tarefa `f5154e14-d0b0-44e7-a109-9eea0a86ed18`):

```text
17:32:52  reservado   Veredito ao vivo     0,03
17:32:52  bloqueado   Exploração em curso  0,02   teto insuficiente: disponível 0,00 USDC, compra de 0,02 USDC
17:32:55  confirmado  Veredito ao vivo     0,03
```

## Dados gratuitos suficientes

Com teto de 0,05 e saldo disponível, dois pedidos terminaram com gasto zero, sem IA e sem reserva no extrato:

- **Destino aprovado pelo cliente:** ignorar, prioridade baixa.
- **Veredito já pago em outra tarefa:** bloquear, prioridade alta, com o dado em cache.

## Como repetir

1. `npm run convidar -- <email>` e trocar a senha provisória no primeiro login.
2. `npm run web`, abrir http://localhost:5173 e entrar.
3. Escolher "Domínio novo em servidor vulnerável", abrir **Opções avançadas**, marcar "Ignorar veredito já pago" e triar com
   teto 0,05. Trocar o teto para 0,03 e triar de novo.
