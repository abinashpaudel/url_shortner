import { Hono } from 'hono';
import type { AppEnv } from '../types/hono';

const health = new Hono<AppEnv>();

// Placeholder handler; replaced by the real handler in TASK-010.
health.get('/health', (c) => c.json({ status: 'ok' }));

export default health;
