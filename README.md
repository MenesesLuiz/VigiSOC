# VigiSOC

🇺🇸 [Read in English](README.en.md)

Agente de IA que tria alertas de segurança e **só paga por inteligência de ameaças quando ela pode
mudar a decisão**, sem passar do orçamento nem do prazo definidos pela empresa. Os pagamentos usam
x402 v2 na Base Sepolia (USDC de teste), com a carteira do agente no AWS KMS.

> Desafio 2 · Compass UOL · Agentic Payments com x402. Dados de negócio fictícios; nenhum dinheiro real.

Slides da apresentação: [docs/apresentacao.pdf](docs/apresentacao.pdf).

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
npm run web:publicar              # gera a página e publica no Amplify Hosting (depois do deploy)
```

A página fica no Amplify Hosting (output `SiteUrl...`, por quê: [docs/hospedagem.md](docs/hospedagem.md)) e também roda local; o agente, a carteira e os dados ficam na AWS.
Ela lê do `.env` só quatro endereços públicos, gravados no build.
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

**Nenhum workflow faz deploy.** O deploy é manual, do terminal ([passo 2](#2-deploy-manual)).

## Do zero, num clone limpo

### 1. Sem AWS: instalar e validar

```bash
git clone https://github.com/MenesesLuiz/VigiSOC.git && cd VigiSOC
nvm use                           # Node 24
npm ci
npm run check                     # passa sem credenciais da AWS
```

### 2. Deploy manual

Feito do terminal, nunca pela CI. Antes do primeiro deploy, ajuste em `cdk.json`:

- `sellerPayTo`: a sua carteira de teste, que recebe os pagamentos do seller;
- `loginDomainPrefix`: um prefixo livre para a página de login do Cognito (é único na região).

```bash
export AWS_PROFILE=vigisoc        # perfil SSO: aws configure sso, depois aws sso login
npx cdk bootstrap                 # uma vez por conta e região
aws iam list-roles --query "Roles[?starts_with(Path, '/aws-reserved/sso.amazonaws.com/')].Arn"   # a role do seu SSO
npx cdk deploy VigiSoc \
  -c operatorRoleArn=<ARN da role SSO> \
  -c operatorUserId=$(aws sts get-caller-identity --query UserId --output text)
```

O `operatorUserId` deixa só a sua sessão assumir a role de pagamento pelo terminal. Sem ele, o deploy funciona e só a
Lambda do agente assina.

### 3. Configurar

```bash
cp .env.example .env
aws cloudformation describe-stacks --stack-name VigiSoc --query 'Stacks[0].Outputs' --output table
```

| Output da stack       | Variável no `.env`     |
| --------------------- | ---------------------- |
| `SellerUrl...`        | `SELLER_API_URL`       |
| `BuyerUrl...`         | `BUYER_API_URL`        |
| `BuyerKeyArn`         | `BUYER_KMS_KEY_ID`     |
| `PaymentRoleArn`      | `PAYMENT_ROLE_ARN`     |
| `ExtratoTable`        | `EXTRATO_TABLE`        |
| `AcessoUserPoolId...` | `COGNITO_USER_POOL_ID` |
| `AcessoClientId...`   | `COGNITO_CLIENT_ID`    |
| `AcessoLoginUrl...`   | `COGNITO_LOGIN_URL`    |
| `SiteUrl...`          | `SITE_URL`             |
| `SiteAppId...`        | `SITE_APP_ID`          |

```bash
npm run carteira                  # endereço do buyer: abasteça em https://faucet.circle.com (USDC, Base Sepolia)
npm run teto -- 0.05              # teto por tarefa, fora do chat; 0 desliga as compras
npm run convidar -- pessoa@exemplo.com
npm run web:publicar              # a página, no endereço de SITE_URL
```

### 4. Acionar com os serviços locais desligados

Seller, agente, carteira e extrato rodam na AWS. Nenhum servidor local é necessário:

```bash
curl -si "$SELLER_API_URL/ofertas"                                  # catálogo grátis
curl -si "$SELLER_API_URL/feed-aberto/reputacao?indicador=203.0.113.10" | head -1   # 402
curl -si -X POST "$BUYER_API_URL/tarefas" -d '{}' | head -1         # 401 sem token
npm run sem-token                 # 401 em todas as rotas do buyer, e o extrato não muda
npm run api -- todos              # os cenários pela API, com o login de um convidado
```

`npm run api` e `npm run web` são só clientes: abrem o login do Cognito no navegador e chamam a API publicada.

## Entrega técnica

- [x] Ambiente e AWS: clone limpo, deploy manual e acionamento sem serviços locais (seção acima); CI só valida
      ([workflow de PR](.github/workflows/pr.yml))
- [x] Integração x402: ofertas HTTP 402 das três rotas na AWS ([evidência 10](docs/evidencias/10-ofertas-402.md)) e
      compra confirmada na Base Sepolia, com o dado entregue ao buyer (evidências [02](docs/evidencias/02-primeira-compra.md)
      e [03](docs/evidencias/03-compra-na-lambda.md))
- [x] Teste de acesso: `401` sem token, sem criar tarefa nem compra; tarefa rodando com token de convidado ([evidência 06](docs/evidencias/06-acesso-e-api.md))
- [x] Carteira e orçamento: chave `ECC_SECG_P256K1` no KMS, que nunca sai de lá; só a role de pagamento assina, por um
      deny explícito na key policy que vale até para administradores ([evidência 01](docs/evidencias/01-sessao-admin-nao-assina.md)).
      Teto definido pela CLI ou pelas opções avançadas, fora do chat; compra autorizada e compra bloqueada antes da
      assinatura ([evidência 04](docs/evidencias/04-teto-insuficiente.md)). Cada `kms:Sign` fica no CloudTrail.
- [x] Viabilidade econômica: um endpoint simulado na Base Mainnet, dois volumes, preço de equilíbrio ([evidência 09](docs/evidencias/09-viabilidade.md))
- [x] Cenários: compra útil, teto insuficiente (0,05 e 0,03), dados gratuitos suficientes (evidências [05](docs/evidencias/05-cenarios-do-agente.md), [06](docs/evidencias/06-acesso-e-api.md) e, pela interface, [07](docs/evidencias/07-interface.md))
