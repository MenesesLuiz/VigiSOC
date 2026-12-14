// Invites one user: Cognito creates the account and emails a temporary password to that person.
// Nobody else sees the password, and this script never prints it.
// Usage: npm run convidar -- pessoa@exemplo.com
import { execFileSync } from 'node:child_process';
import { env } from './lib/config.js';

const email = process.argv[2] ?? '';
if (!/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email)) {
  throw new Error('Uso: npm run convidar -- pessoa@exemplo.com');
}
execFileSync(
  'aws',
  [
    'cognito-idp',
    'admin-create-user',
    ...['--user-pool-id', env('COGNITO_USER_POOL_ID')],
    ...['--username', email],
    ...['--user-attributes', `Name=email,Value=${email}`, 'Name=email_verified,Value=true'],
    ...['--desired-delivery-mediums', 'EMAIL'],
    ...['--region', env('AWS_REGION')],
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);
console.log(`Convite enviado para ${email}. A senha provisória vale por 3 dias.`);
