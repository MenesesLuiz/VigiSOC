# VigiSOC

Agente de IA que tria alertas de segurança e **só paga por inteligência de ameaças quando ela pode
mudar a decisão**, sem passar do orçamento nem do prazo definidos pela empresa. Os pagamentos usam
x402 v2 na Base Sepolia (USDC de teste), com a carteira do agente no AWS KMS.

> Desafio 2 · Compass UOL · Agentic Payments com x402. Dados de negócio fictícios; nenhum dinheiro real.

## O problema

O analista N1 de um SOC recebe centenas de alertas por dia e decide, para cada IP ou domínio:
**bloquear, escalar ou ignorar**. A maioria é falso positivo. O VigiSOC não muda o que o SIEM
detecta: muda o que chega até o analista.

## Como funciona

1. **Caminho rápido, grátis:** allowlist do cliente e cache de vereditos já comprados.
2. **Decisão de compra:** o agente lê o catálogo público (preço, cobertura, atualização, tempo de
   resposta) e compra só o que pode mudar a decisão, dentro do saldo e do prazo.
3. **Pagamento x402:** o backend reserva o valor, valida rede, ativo, destinatário e valor, e só então
   assina pelo KMS.
4. **Resposta:** recomendação + recibo (o que comprou, por quê, quanto gastou, quanto tempo levou).

### Ofertas do seller

| Endpoint                           | Preço (USDC teste) | Informação                                                |
| ---------------------------------- | -----------------: | --------------------------------------------------------- |
| `GET /feed-aberto/reputacao`       |               0,01 | Reputação agregada de listas abertas, atualização diária  |
| `POST /threat-intel/veredito`      |               0,03 | Veredito ao vivo com confiança e contexto                 |
| `GET /vulnerabilidades/exploracao` |               0,02 | Se a vulnerabilidade do alerta está sendo explorada agora |

### KPIs

- **Falsos positivos descartados** (o ganho) e **ataques deixados passar** (o risco, meta zero).
- Tempo de triagem e custo por alerta (gasto em USDC de teste informado à parte).

Nos mesmos 40 alertas simulados (28 inofensivos, 12 ataques), com gabarito definido antes
([evidência 08](docs/evidencias/08-comparacao-kpi.md)):

| Estratégia            | Falsos positivos descartados | Ataques deixados passar | Gasto (USDC de teste) |
| --------------------- | ---------------------------: | ----------------------: | --------------------: |
| Escalar tudo          |                           0% |                       0 |                  0,00 |
| Só o feed mais barato |                          43% |                       1 |                  0,36 |
| **Agente**            |                      **79%** |                   **0** |                  0,85 |

## Desenvolvimento

Requisitos: Node 24 (`.nvmrc`), AWS CLI com SSO, [uv](https://docs.astral.sh/uv/) para o pre-commit.

```bash
npm ci
uvx pre-commit install            # hooks de pre-commit e commit-msg
npm run check                     # o mesmo que a CI roda: format, lint, tipos, testes, synth + cdk-nag
```

### Interface

```bash
npm run web                       # abre em http://localhost:5173, falando com a API e o agente na AWS
```

A página roda local; o agente, a carteira e os dados ficam na AWS. Ela lê do `.env` só quatro endereços públicos.
O login é na página do Cognito, só para convidados (`npm run convidar -- <email>`). Sem a interface, os mesmos cenários
rodam pela API publicada com `npm run api -- todos`.

### Portões de qualidade

Adaptados do repositório do workshop ("a pipeline é a arquitetura"):

| Camada       | O que garante                                                                         | Onde                         |
| ------------ | ------------------------------------------------------------------------------------- | ---------------------------- |
| Local        | formatação, lint, tipos, segredos antes do push                                       | `.pre-commit-config.yaml`    |
| PR           | lint, tipos, testes (cobertura ≥ 80%), `cdk synth` + cdk-nag                          | `.github/workflows/pr.yml`   |
| SAST         | Semgrep (regras padrão + IAM do CDK + carteira sem chave privada), CodeQL             | `.semgrep/`, `codeql.yml`    |
| Segredos     | gitleaks local e na CI                                                                | pre-commit, job `secrets`    |
| Supply chain | versões exatas, sem scripts de instalação, Dependabot com cooldown, dependency-review | `.npmrc`, `dependabot.yml`   |
| A própria CI | actions por SHA, permissões mínimas (zizmor)                                          | job `workflows`              |
| Merge        | checks obrigatórios, squash, CODEOWNERS                                               | `.github/rulesets/main.json` |

**Nenhum workflow faz deploy.** O deploy é manual, do terminal (seção abaixo).

## Entrega técnica

Em construção, uma etapa por PR:

- [ ] Ambiente e AWS: configurar e testar a partir de um clone limpo; deploy manual com `cdk deploy`
- [ ] Integração x402: ofertas HTTP 402 das três rotas e uma compra confirmada na Base Sepolia (primeira compra local: [evidência 02](docs/evidencias/02-primeira-compra.md))
- [x] Teste de acesso: `401` sem token, sem criar tarefa nem compra; tarefa rodando com token de convidado ([evidência 06](docs/evidencias/06-acesso-e-api.md))
- [ ] Carteira e orçamento: custódia no KMS, permissões de assinatura, compra autorizada e compra bloqueada (só a role de pagamento assina: [evidência 01](docs/evidencias/01-sessao-admin-nao-assina.md))
- [x] Viabilidade econômica: um endpoint simulado na Base Mainnet, dois volumes, preço de equilíbrio ([evidência 09](docs/evidencias/09-viabilidade.md))
- [x] Cenários: compra útil, teto insuficiente (0,05 e 0,03), dados gratuitos suficientes (evidências [05](docs/evidencias/05-cenarios-do-agente.md), [06](docs/evidencias/06-acesso-e-api.md) e, pela interface, [07](docs/evidencias/07-interface.md))
