import { createGatewayApp } from './api/gatewayApp.js';
import { loadGatewayConfig } from './config/gatewayConfig.js';

const config = loadGatewayConfig();
const app = createGatewayApp({ config });

await app.listen({
  host: config.host,
  port: config.port,
});
