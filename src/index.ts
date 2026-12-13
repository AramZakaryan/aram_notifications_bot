import { startHttpServer } from './presentation/http-server.ts';
import { getWebhookSecret } from './config/webhook.ts';

const port = Number(process.env.PORT ?? 4400);
const server = await startHttpServer(port, getWebhookSecret());
const address = server.address();
if (!address || typeof address === 'string') {
  throw new Error('The health server did not bind to a TCP port.');
}
console.log(`Health endpoint: http://${address.address}:${address.port}/health`);
