import { handle } from 'hono/aws-lambda';
import { createApp } from './app';
import { buildServices } from './container';

// Built once per cold start and reused across warm invocations.
const app = createApp(buildServices());

/** AWS Lambda entry point (API Gateway HTTP API, payload v2). */
export const handler = handle(app);
