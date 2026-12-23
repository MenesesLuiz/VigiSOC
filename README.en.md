# VigiSOC

🇧🇷 [Leia em português](README.md)

AI agent that triages security alerts and **only pays for threat intelligence when it can change the
decision**, without exceeding the budget or the deadline set by the company. Payments use x402 v2 on
Base Sepolia (test USDC), with the agent's wallet in AWS KMS.

> Challenge 2 · Compass UOL · Agentic Payments with x402. Fictitious business data; no real money.

Presentation slides: [docs/apresentacao.pdf](docs/apresentacao.pdf). The slides and the documents linked
below are in Portuguese.

## The problem

A tier 1 SOC analyst receives hundreds of alerts a day and has to decide, for each IP or domain:
**block, escalate or ignore**. Most of them are false positives. VigiSOC does not change what the SIEM
detects: it changes what reaches the analyst.

## How it works

1. **Fast path, free:** the customer's allowlist and a cache of verdicts already bought.
2. **Purchase decision:** the agent reads the public catalog (price, coverage, freshness, response
   time) and buys only what can change the decision, within the balance and the deadline.
3. **x402 payment:** the backend reserves the amount, validates the network, asset, recipient and
   amount, and only then signs through KMS.
4. **Answer:** recommendation + receipt (what it bought, why, how much it spent, how long it took).

### Seller offers

| Endpoint                           | Price (test USDC) | Information                                              |
| ---------------------------------- | ----------------: | -------------------------------------------------------- |
| `GET /feed-aberto/reputacao`       |              0.01 | Aggregated reputation from open lists, updated daily     |
| `POST /threat-intel/veredito`      |              0.03 | Live verdict with confidence and context                 |
| `GET /vulnerabilidades/exploracao` |              0.02 | Whether the alert's vulnerability is being exploited now |

### KPIs

- **False positives dismissed** (the gain) and **attacks missed** (the risk, target zero).
- Triage time and cost per alert (test USDC spending reported separately).

On the same 40 simulated alerts (28 harmless, 12 attacks), with the answer key defined beforehand
([evidence 08](docs/evidencias/08-comparacao-kpi.md)):

| Strategy               | False positives dismissed | Attacks missed | Spent (test USDC) |
| ---------------------- | ------------------------: | -------------: | ----------------: |
| Escalate everything    |                        0% |              0 |              0.00 |
| Only the cheapest feed |                       43% |              1 |              0.36 |
| **Agent**              |                   **79%** |          **0** |              0.85 |

## Development

Requirements: Node 24 (`.nvmrc`), AWS CLI with SSO, [uv](https://docs.astral.sh/uv/) for pre-commit.

```bash
npm ci
uvx pre-commit install            # pre-commit and commit-msg hooks
npm run check                     # same as CI: format, lint, types, tests, synth + cdk-nag
```

### Interface

```bash
npm run web                       # opens at http://localhost:5173, talking to the API and the agent on AWS
npm run web:publicar              # builds the page and publishes it to Amplify Hosting (after the deploy)
```

The page is hosted on Amplify Hosting (output `SiteUrl...`, the reasons: [docs/hospedagem.md](docs/hospedagem.md)) and also runs
locally; the agent, the wallet and the data stay on AWS. It reads only four public addresses from `.env`, embedded at build time.
Login happens on the Cognito page, for invited users only (`npm run convidar -- <email>`). Without the interface, the same
scenarios run through the published API with `npm run api -- todos`.

### Quality gates

Adapted from the workshop repository ("the pipeline is the architecture"):

| Layer        | What it guarantees                                                                | Where                        |
| ------------ | --------------------------------------------------------------------------------- | ---------------------------- |
| Local        | formatting, lint, types, secrets before the push                                  | `.pre-commit-config.yaml`    |
| PR           | lint, types, tests (coverage ≥ 80%), `cdk synth` + cdk-nag                        | `.github/workflows/pr.yml`   |
| SAST         | Semgrep (default rules + CDK IAM + wallet without a private key), CodeQL          | `.semgrep/`, `codeql.yml`    |
| Secrets      | gitleaks locally and in CI                                                        | pre-commit, `secrets` job    |
| Supply chain | exact versions, no install scripts, Dependabot with a cooldown, dependency-review | `.npmrc`, `dependabot.yml`   |
| CI itself    | actions pinned by SHA, minimal permissions (zizmor)                               | `workflows` job              |
| Merge        | required checks, squash, CODEOWNERS                                               | `.github/rulesets/main.json` |

**No workflow deploys.** The deploy is manual, from the terminal ([step 2](#2-manual-deploy)).

## From scratch, on a clean clone

### 1. Without AWS: install and validate

```bash
git clone https://github.com/MenesesLuiz/VigiSOC.git && cd VigiSOC
nvm use                           # Node 24
npm ci
npm run check                     # passes without AWS credentials
```

### 2. Manual deploy

Done from the terminal, never by CI. Before the first deploy, adjust `cdk.json`:

- `sellerPayTo`: your own test wallet, which receives the seller's payments;
- `loginDomainPrefix`: an available prefix for the Cognito login page (it is unique per region).

```bash
export AWS_PROFILE=vigisoc        # SSO profile: aws configure sso, then aws sso login
npx cdk bootstrap                 # once per account and region
aws iam list-roles --query "Roles[?starts_with(Path, '/aws-reserved/sso.amazonaws.com/')].Arn"   # your SSO role
npx cdk deploy VigiSoc \
  -c operatorRoleArn=<SSO role ARN> \
  -c operatorUserId=$(aws sts get-caller-identity --query UserId --output text)
```

`operatorUserId` lets only your session assume the payment role from the terminal. Without it, the deploy works and only
the agent's Lambda signs.

### 3. Configure

```bash
cp .env.example .env
aws cloudformation describe-stacks --stack-name VigiSoc --query 'Stacks[0].Outputs' --output table
```

| Stack output          | Variable in `.env`     |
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
npm run carteira                  # buyer address: fund it at https://faucet.circle.com (USDC, Base Sepolia)
npm run teto -- 0.05              # spending cap per task, outside the chat; 0 turns purchases off
npm run convidar -- person@example.com
npm run web:publicar              # the page, at the SITE_URL address
```

### 4. Run it with the local services off

The seller, agent, wallet and statement run on AWS. No local server is needed:

```bash
curl -si "$SELLER_API_URL/ofertas"                                  # free catalog
curl -si "$SELLER_API_URL/feed-aberto/reputacao?indicador=203.0.113.10" | head -1   # 402
curl -si -X POST "$BUYER_API_URL/tarefas" -d '{}' | head -1         # 401 without a token
npm run sem-token                 # 401 on every buyer route, and the statement does not change
npm run api -- todos              # the scenarios through the API, with an invited user's login
```

`npm run api` and `npm run web` are only clients: they open the Cognito login in the browser and call the published API.

## Technical deliverables

- [x] Environment and AWS: clean clone, manual deploy and use without local services (section above); CI only validates
      ([PR workflow](.github/workflows/pr.yml))
- [x] x402 integration: HTTP 402 offers from the three routes on AWS ([evidence 10](docs/evidencias/10-ofertas-402.md)) and a
      purchase confirmed on Base Sepolia, with the data delivered to the buyer (evidence [02](docs/evidencias/02-primeira-compra.md)
      and [03](docs/evidencias/03-compra-na-lambda.md))
- [x] Access test: `401` without a token, creating no task or purchase; task running with an invited user's token ([evidence 06](docs/evidencias/06-acesso-e-api.md))
- [x] Wallet and budget: `ECC_SECG_P256K1` key in KMS, which never leaves it; only the payment role signs, through an
      explicit deny in the key policy that applies even to administrators ([evidence 01](docs/evidencias/01-sessao-admin-nao-assina.md)).
      Cap set through the CLI or the advanced options, outside the chat; one purchase authorized and one blocked before
      signing ([evidence 04](docs/evidencias/04-teto-insuficiente.md)). Every `kms:Sign` is recorded in CloudTrail.
- [x] Economic viability: one endpoint simulated on Base Mainnet, two volumes, break-even price ([evidence 09](docs/evidencias/09-viabilidade.md))
- [x] Scenarios: useful purchase, insufficient cap (0.05 and 0.03), free data being enough (evidence [05](docs/evidencias/05-cenarios-do-agente.md), [06](docs/evidencias/06-acesso-e-api.md) and, through the interface, [07](docs/evidencias/07-interface.md))
