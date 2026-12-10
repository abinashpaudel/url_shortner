import { Hono } from 'hono';

const health = new Hono();

// Placeholder handler; replaced by the real handler in TASK-010.
health.get('/health', (c) => c.json({ status: 'ok' }));

export default health;
