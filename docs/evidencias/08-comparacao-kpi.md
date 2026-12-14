# Evidência 08: o KPI antes e depois, nos mesmos alertas

Data: 2026-12-14. Alertas **simulados**, com gabarito definido e registrado em commit antes de cada execução. O agente rodou
na AWS, pela API publicada e com login, com teto de 0,05 USDC e 10 s. Pagamentos na Base Sepolia, em USDC de teste.

## Resultado

40 alertas de validação (`data/alertas-validacao.json`): 28 inofensivos e 12 ataques.

| Estratégia             | Falsos positivos descartados | Ataques deixados passar | Alertas para o analista | Bloqueios indevidos |
| ---------------------- | ---------------------------: | ----------------------: | ----------------------: | ------------------: |
| Escalar tudo (partida) |                 0 de 28 (0%) |                       0 |                      40 |                   0 |
| Só o feed mais barato  |               12 de 28 (43%) |                       1 |                      22 |                   1 |
| **Agente VigiSOC**     |           **22 de 28 (79%)** |                   **0** |                   **7** |                   1 |

**Gasto com consultas, informado à parte:** 0,85 USDC de teste no agente (0,021 por alerta, 43 compras, todas confirmadas na
rede) e 0,36 no feed (calculado). **Tempo do agente:** 3,9 s na mediana e 7,7 s no pior caso.

**Que decisão fez a diferença:** pagar o veredito quando o feed não resolve. Ela fechou 11 falsos positivos que o feed deixaria
para o analista: 8 de domínio ou IP visto pela primeira vez hoje (um saiu do cache, de graça) e 3 que o feed marcava como
"suspeito". Em troca, o agente escalou 1 que o feed teria fechado (B15).

## As três rodadas

| Rodada                                                   | Alertas                  | Descartados    | Ataques que passaram | Gasto |
| -------------------------------------------------------- | ------------------------ | -------------- | -------------------: | ----: |
| 1, primeira versão                                       | `alertas.json`           | 20 de 28 (71%) |                **1** |  0,79 |
| 2, com a regra no código e uma frase a mais na instrução | `alertas-validacao.json` | 24 de 28 (86%) |                    0 |  0,88 |
| 3, **versão publicada**, sem essa frase                  | `alertas-validacao.json` | 22 de 28 (79%) |                    0 |  0,85 |

**Rodada 1.** No alerta A32, o fornecedor respondeu "benigno" com 55% de confiança e o modelo ignorou um ataque. A correção é
uma **regra no código**: "ignorar" só vale com dado comprado sobre aquele indicador que diga benigno (veredito com 80% ou mais,
ou o feed quando não há veredito). Sem isso, o código troca a resposta por "escalar". A instrução também passou a dizer que
"suspeito" no feed é inconclusivo e pede o veredito.

**Rodada 2.** Os alertas são novos, com gabarito registrado antes: medir nos mesmos que revelaram a falha não provaria nada. Mas a
frase "veredito fraco não basta: escale", posta na instrução, fez o modelo escalar também o domínio confirmado como malicioso
do cenário com teto 0,03 (4 de 4 vezes; sem ela, voltou a bloquear). A frase saiu, porque a regra do código já cobre o caso.

**Rodada 3.** É o número que vale, por ser o da versão publicada, embora menor que o da rodada 2. No alerta B30, um ataque com
veredito "benigno" de 58%, o modelo tentou ignorar de novo e a regra do código o escalou. Ela agiu em 3 alertas (B13, B30 e
B37). Os sete cenários do enunciado foram repetidos com esta versão, com os resultados esperados.

## Como a comparação foi feita

- **Mesma entrada:** as três estratégias recebem os mesmos 40 alertas. O gabarito nunca é enviado ao agente, e um teste confere
  que o texto do alerta não o entrega.
- **Feed sem desvantagem:** ele também usa, de graça, a lista de destinos aprovados. O resultado dele é calculado pela tabela do
  vendedor, sem pagar: malicioso bloqueia, benigno ignora, o resto escala.
- **Fornecedores imperfeitos de propósito:** 2 alertas têm feed desatualizado e 5 têm veredito fraco ou sem dados.
- **Cache limpo** antes de cada rodada. Dois alertas repetem um indicador, para o cache aparecer.

## Limites

- Os dados são simulados, e a proporção de cada situação foi escolhida por nós. O percentual vale para estes alertas; com
  alertas de um cliente, seria outro.
- A validação repete os tipos de situação da rodada 1, com indicadores e textos novos. Doze ataques são uma amostra pequena:
  zero nesta amostra não é garantia de zero.
- O modelo varia um pouco entre rodadas, e o percentual acompanha. Em B26 faltou tempo para o veredito, e o agente escalou.
- O agente bloqueou um inofensivo (B32), porque confiou num feed desatualizado. Como ele só recomenda, o analista ainda revê.
- Um ataque de feed desatualizado (B38) foi bloqueado pelo texto do alerta, sem comprar o veredito. Se o feed errar e o alerta
  não trouxer nenhum sinal, o agente erra junto com o feed.

## Como repetir

```bash
npm run comparacao -- data/alertas-validacao.json resultado.json
```

Pede login no navegador e gasta cerca de 0,90 USDC de teste. Resultado de cada alerta, com motivo e transações:
[rodada 1](08-rodada-1.json), [rodada 2](08-validacao-1.json) e [rodada 3](08-validacao-2.json).
