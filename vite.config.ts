import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  envDir: '..',
  // Only these reach the page. All are public; no prefix may ever match a secret.
  envPrefix: ['COGNITO_LOGIN_URL', 'COGNITO_CLIENT_ID', 'BUYER_API_URL', 'SELLER_API_URL'],
  // Same origin the API's CORS and the Cognito client accept.
  server: { host: 'localhost', port: 5173, strictPort: true },
  // Never inline small files as data: URIs; the page's CSP only allows fonts from 'self'.
  build: { assetsInlineLimit: 0 },
});
