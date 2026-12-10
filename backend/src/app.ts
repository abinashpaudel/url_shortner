import { Hono } from 'hono';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { logger } from './middleware/logger';
import { requestId } from './middleware/requestId';
import health from './routes/health';
import type { AppEnv } from './types/hono';

const app = new Hono<AppEnv>();

// Order matters: requestId must run first so the logger and error handler can use the ID.
app.use('*', requestId);
app.use('*', logger);

app.route('/', health);

app.onError(errorHandler);
app.notFound(notFoundHandler);

export default app;
