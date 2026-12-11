# Evidência 03: compra x402 no seller publicado na AWS

Data: 2026-12-11. Seller em Lambda atrás de um HTTP API público (sem login: o pagamento é o controle de acesso),
com log de acesso e limite de 20 req/s. Mesmo cliente da evidência 02, com `SELLER_API_URL` apontando para a AWS.

- Catálogo grátis: `GET /ofertas` responde 200 com preço, cobertura, atualização e tempo de resposta de cada oferta.
- Sem pagamento: `POST /threat-intel/veredito` responde **402** (0,9 s, com partida a frio da Lambda).
- Com pagamento: `GET /feed-aberto/reputacao?indicador=203.0.113.10` responde 200 com o dado fictício
  (`reputacao: malicioso`, 7 listas) depois da liquidação.

Transação: https://sepolia.basescan.org/tx/0x0f098b7f126207e13010bbec885138752f615e556567cafda311738b1fe79b10
(0,01 USDC do buyer KMS para o `payTo` do seller).
