# Evidência 09: viabilidade econômica na Base Mainnet

Simulação de 2026-12-14 para `POST /threat-intel/veredito`, a 0,03 USDC por consulta. Nenhum pagamento foi feito na Mainnet: as
compras da demo ficam na Base Sepolia. Valores em dólar, com 1 USDC = US$ 1. Região `us-east-1`, sem descontar as franquias
gratuitas da AWS. Para refazer a conta: `npm run viabilidade`.

## Vendedor

| Vereditos por mês | Receita | Liquidação (CDP) |  AWS | Dados | **Resultado** | Preço de equilíbrio |
| ----------------: | ------: | ---------------: | ---: | ----: | ------------: | ------------------: |
|             2.000 |   60,00 |             1,00 | 0,03 | 99,00 |    **−40,03** |              0,0500 |
|            20.000 |  600,00 |            19,00 | 0,29 | 99,00 |   **+481,71** |              0,0059 |

A 0,03 USDC, o equilíbrio está em **3.381 vereditos por mês**. O custo que decide é o dos dados, e não o da AWS nem o do
pagamento. Com dados a US$ 25 por mês, o equilíbrio cai para 834 vendas; a US$ 500, sobe para 17.216.

## Comprador

Custo por alerta triado: **US$ 0,0265**, medido na rodada 3 da [evidência 08](08-comparacao-kpi.md).

| Vereditos por mês | Alertas triados | Consultas x402 | Inferência | Custódia (KMS) | Demais AWS |    **Total** |
| ----------------: | --------------: | -------------: | ---------: | -------------: | ---------: | -----------: |
|             2.000 |           4.211 |          89,48 |      21,67 |           1,07 |       0,24 |   **112,46** |
|            20.000 |          42.105 |         894,73 |     216,64 |           1,68 |       2,41 | **1.115,47** |

"Consultas" soma as três ofertas que o agente usa, e não só o veredito. Cerca de 80% do custo é dado comprado, por isso escolher
bem o fornecedor importa mais que trocar de modelo. Cada falso positivo descartado custou US$ 0,048 (40 alertas x 0,0265 / 22).

O comprador não paga gás: ele só assina a autorização, e quem envia a transação é o facilitador.

## Facilitador ou liquidação própria

| Opção              |                   Custo por venda | Observação                                         |
| ------------------ | --------------------------------: | -------------------------------------------------- |
| Facilitador CDP    | 0 até 1.000 por mês, depois 0,001 | Usado na conta acima. Inclui o gás                 |
| Liquidação própria |                           0,00074 | 0,00073 de gás na L2 e 0,00001 de publicação na L1 |

Com 20.000 vendas, a liquidação própria custaria cerca de US$ 15 contra US$ 19. Não compensa: a diferença é de US$ 4 por mês, e
passaríamos a cuidar de uma carteira com ETH, da fila de transações e da variação do gás.

## Hipóteses

- **Dados do vendedor, US$ 99 por mês:** preço do plano Premium do AbuseIPDB, usado só como ordem de grandeza. Revender dados de
  terceiros exige contrato próprio, que pode custar mais.
- **Volumes:** no teste, o agente comprou 19 vereditos em 40 alertas. Nessa proporção, 2.000 vereditos são 4.211 alertas por
  mês, e 20.000 são 42.105. Com outra mistura de alertas, a proporção muda.
- **AWS por venda do vendedor, US$ 0,000014:** duas chamadas (a que recebe o 402 e a paga), 3 s de Lambda com 256 MB (a média
  medida foi 1,6 s por venda) e 4 kB de log.
- **AWS do comprador:** CloudWatch durante a rodada 3: 141.171 tokens de entrada, 9.186 de saída, 144,3 s de Lambda com 1 GB,
  497 escritas e 84,5 leituras no DynamoDB. Logs e tráfego de saída ficaram fora, por serem centavos.
- **Cognito:** zero, porque um SOC fica muito abaixo da franquia de 10.000 usuários ativos por mês.
- **Gás:** 85.728 unidades, medidas numa compra nossa na Sepolia, a 0,006 gwei, com ETH a US$ 1.422,33. É o preço daquele momento.
- **Fora da conta:** impostos, pessoas, suporte e a conversão de USDC em reais.

## Fontes (lidas em 2026-12-14)

| Dado                            | Valor                                                    | Fonte                                                                                                     |
| ------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Facilitador                     | 1.000 grátis por mês, depois US$ 0,001                   | [CDP](https://docs.cdp.coinbase.com/x402/seller/facilitator)                                              |
| KMS                             | US$ 1 por chave por mês; US$ 0,15 por 10.000 assinaturas | [KMS](https://aws.amazon.com/kms/pricing/)                                                                |
| Lambda ARM                      | US$ 0,0000133334 por GB-s; US$ 0,20 por milhão           | [Lambda](https://aws.amazon.com/lambda/pricing/)                                                          |
| API HTTP                        | US$ 1,00 por milhão                                      | [API Gateway](https://aws.amazon.com/api-gateway/pricing/)                                                |
| DynamoDB                        | US$ 0,625 por milhão de escritas; 0,125 de leituras      | [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/)                                            |
| CloudWatch Logs                 | US$ 0,50 por GB                                          | [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/)                                                  |
| Claude Haiku 4.5 (perfil `us.`) | US$ 1,10 e 5,50 por milhão de tokens (entrada e saída)   | [Bedrock](https://aws.amazon.com/bedrock/pricing/)                                                        |
| Cognito                         | 10.000 usuários ativos por mês grátis                    | [Cognito](https://aws.amazon.com/cognito/pricing/)                                                        |
| Dados de reputação              | US$ 99 por mês                                           | [AbuseIPDB](https://www.abuseipdb.com/pricing)                                                            |
| Taxas da Base                   | L2 por `eth_gasPrice`; L1 por `getL1FeeUpperBound`       | [Base](https://docs.base.org/specifications/transactions/network-fees), consultadas em `mainnet.base.org` |
| ETH                             | US$ 1.422,33                                             | API pública da Coinbase                                                                                   |

Os preços da AWS, exceto o do Cognito, vieram da AWS Price List API, com publicação entre 2026-12-10 e 2026-12-14.
