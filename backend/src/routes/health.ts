import { Hono } from 'hono';
import { healthHandler } from '../handlers/health';
import type { AppEnv } from '../types/hono';

const health = new Hono<AppEnv>();

health.get('/health', healthHandler);

export default health;
