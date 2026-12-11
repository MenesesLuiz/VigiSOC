// Sets or shows the spend cap for new tasks. Runs as the operator: the payer role cannot write it.
// Usage: npm run teto            (show)
//        npm run teto -- 0.03    (set 0.03 test USDC; 0 disables purchases)
import { precoAtomico } from '../buyer/src/comprador.js';
import { usdc } from '../buyer/src/extrato.js';
import { extrato } from './lib/config.js';

const valor = process.argv[2];
const ledger = extrato('operador');
if (valor !== undefined) await ledger.definirTeto(precoAtomico(`$${valor}`));
console.log(`teto por tarefa: ${usdc(await ledger.lerTeto())}`);
