# Evidência 01: só a role de pagamento assina com a chave da carteira

Data: 2026-12-11. A sessão SSO de administrador da conta (`AWSReservedSSO_AlunoAdmin_...`) tenta
assinar diretamente com a chave KMS do buyer e é bloqueada pelo deny explícito da key policy
(`OnlyPaymentRoleSigns`), mesmo tendo permissões de admin no IAM.

```text
$ aws kms sign --key-id <BuyerKeyArn> --message-type DIGEST --signing-algorithm ECDSA_SHA_256 --message <32 bytes>
An error occurred (AccessDeniedException) when calling the Sign operation: User:
arn:aws:sts::<conta>:assumed-role/AWSReservedSSO_AlunoAdmin_07d3042bd87bec50/<sessao> is not
authorized to perform: kms:Sign on resource: arn:aws:kms:us-east-1:<conta>:key/812b416d-...
with an explicit deny in a resource-based policy.
```

Assumindo a role de pagamento (`npm run carteira`), a mesma pessoa lê a chave pública e obtém o
endereço do buyer: `0x7d43A177BcdCBA00a37F8C2B66974a4cE281e2E6` (Base Sepolia).
