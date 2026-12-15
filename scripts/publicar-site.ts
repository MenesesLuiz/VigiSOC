// Publishes the built page (web/dist) on Amplify Hosting as a zip upload, the "deploy without Git"
// path. Deploy is manual: run it after `cdk deploy`, with the stack outputs in .env.
// Usage: npm run web:publicar
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { env } from './lib/config.js';
import { zip } from './lib/zip.js';

const aws = (...args: string[]) =>
  execFileSync('aws', [...args, '--region', env('AWS_REGION'), '--output', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
const app = ['--app-id', env('SITE_APP_ID'), '--branch-name', 'main'];

const raiz = 'web/dist';
const arquivos = readdirSync(raiz, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => {
    const caminho = join(f.parentPath, f.name);
    const nome = caminho.slice(raiz.length + 1).replaceAll('\\', '/');
    return { nome, dados: readFileSync(caminho) };
  });

const { jobId, zipUploadUrl } = JSON.parse(aws('amplify', 'create-deployment', ...app)) as {
  jobId: string;
  zipUploadUrl: string;
};
const envio = await fetch(zipUploadUrl, { method: 'PUT', body: zip(arquivos) });
if (!envio.ok) throw new Error(`Amplify recusou o envio: HTTP ${String(envio.status)}`);
aws('amplify', 'start-deployment', ...app, '--job-id', jobId);

for (;;) {
  const { job } = JSON.parse(aws('amplify', 'get-job', ...app, '--job-id', jobId)) as {
    job: { summary: { status: string } };
  };
  const { status } = job.summary;
  if (status === 'SUCCEED') break;
  if (['FAILED', 'CANCELLED'].includes(status)) throw new Error(`Amplify: implantação ${status}`);
  await setTimeout(3000);
}
console.log(`publicado: ${env('SITE_URL')} (${String(arquivos.length)} arquivos)`);
