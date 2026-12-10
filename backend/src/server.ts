import { serve } from '@hono/node-server';
import { createApp } from './app';
import { buildServices } from './container';

const port = Number(process.env.PORT ?? 3000);
const app = createApp(buildServices());

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Local dev server listening on http://localhost:${info.port}`);
});
