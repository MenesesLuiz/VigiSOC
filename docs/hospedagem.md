# Por que a página fica no Amplify Hosting

Data: 2026-12-15.

## O que a página precisa

- **Endereço público com HTTPS.** O Cognito só aceita endereço de retorno do login sem HTTPS para `localhost`. Fora do
  computador de quem apresenta, a página precisa de HTTPS.
- **Só arquivos estáticos.** O agente, a carteira, o extrato e o login já estão na AWS. A página é HTML, CSS e
  JavaScript gerados pelo Vite e chama a API publicada.
- **Deploy manual.** É a regra 6 do `AGENTS.md`: nenhum workflow publica nada, e nenhum repositório Git fica ligado a um
  serviço que publica sozinho.

## Opções consideradas

| Opção                                   | Resultado                                                                      |
| --------------------------------------- | ------------------------------------------------------------------------------ |
| S3 privado com CloudFront               | **Bloqueada** na conta do fellowship (abaixo)                                  |
| S3 como site estático                   | Só HTTP, e o bucket teria de ser público. O Cognito recusa o retorno           |
| API Gateway ou Lambda servindo arquivos | Funciona, mas é código nosso para servir arquivo estático, sem cache de CDN    |
| **Amplify Hosting**                     | HTTPS e CDN gerenciados, publicação manual por envio de `.zip`, sem Git ligado |

## O bloqueio do CloudFront

O primeiro plano era um bucket S3 privado servido pelo CloudFront com Origin Access Control. O `cdk deploy` falhou ao
criar o Origin Access Control:

```text
CREATE_FAILED | AWS::CloudFront::OriginAccessControl
... is not authorized to perform: cloudfront:CreateOriginAccessControl ... with an explicit deny in a service
control policy
```

A negação vem de uma SCP da organização, não da stack. A mesma SSO não consegue nem listar distribuições
(`cloudfront:ListDistributions` também é negado). O CloudFormation desfez a atualização sozinho, e a stack voltou ao
estado anterior sem mudança (`npm run sem-token`: 401 em todas as rotas, extrato intacto).

## Por que o Amplify Hosting

- **HTTPS e CDN prontos:** endereço `https://main.<app>.amplifyapp.com`, sem certificado nem domínio para gerenciar.
  O Amplify usa uma CDN que o próprio serviço administra; a conta não cria nem controla distribuições do CloudFront.
- **Deploy continua manual:** `npm run web:publicar` gera a página, envia um `.zip` ao Amplify
  (`create-deployment` e `start-deployment`, o caminho "deploy without Git") e espera a publicação terminar. Nenhum
  repositório fica ligado ao Amplify, e a stack não precisa de bucket próprio.
- **Mesma escolha dos colegas:** outros fellows do programa também publicaram as páginas dos seus desafios no
  Amplify Hosting.

## Segurança

- O Amplify envia HSTS, `X-Content-Type-Options: nosniff` e `X-Frame-Options: DENY` em todos os arquivos.
- A política de conteúdo (CSP) continua no `<meta>` da página: só scripts, estilos e fontes do próprio site, e conexões
  só com a API do buyer, o catálogo do seller e o login do Cognito.
- O endereço do Amplify entra nos retornos de login e saída do Cognito e no CORS da API do buyer, ao lado do
  `localhost:5173` de desenvolvimento. Nenhum outro site pode chamar a API pelo navegador.

## Como publicar

Depois do `cdk deploy`, com os outputs `SiteUrl...` e `SiteAppId...` no `.env`:

```bash
npm run web:publicar
```
