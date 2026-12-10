import { UAParser } from 'ua-parser-js';
import type { DeviceType } from '../types/analytics';

// ua-parser-js v1 does not detect crawlers, so known bots and HTTP libraries are matched first.
// Keep ua-parser-js on v1: v2 changed licence from MIT to AGPL.
const BOT_PATTERN =
  /bot\b|bot\/|crawl|spider|slurp|facebookexternalhit|embedly|curl\/|wget\/|python-requests|python-urllib|httpclient|go-http-client|okhttp|axios\/|node-fetch|headless/i;

/**
 * Classifies a User-Agent into the four dashboard buckets.
 * An empty User-Agent is treated as a bot: real browsers always send one.
 * Known limitation: iPadOS 13+ sends a desktop Safari UA, so it is counted as desktop.
 */
export function parseDevice(userAgent: string): DeviceType {
  if (userAgent.trim().length === 0 || BOT_PATTERN.test(userAgent)) return 'bot';

  const type = new UAParser(userAgent).getDevice().type;
  if (type === 'mobile' || type === 'wearable') return 'mobile';
  if (type === 'tablet') return 'tablet';
  return 'desktop';
}
