import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { AnalyticsEvent, DeviceType } from '../types/analytics';
import { docClient, requireEnv } from './dynamoClient';

/** Partition key for all click events of a link. Single source of truth for the key format. */
export function analyticsPk(code: string): string {
  return `LINK#${code}`;
}

function toEvent(item: Record<string, unknown>): AnalyticsEvent {
  return {
    pk: item.pk as string,
    sk: item.sk as string,
    timestamp: item.timestamp as string,
    ipHash: item.ipHash as string,
    userAgent: (item.userAgent as string | undefined) ?? '',
    deviceType: item.deviceType as DeviceType,
    referrer: (item.referrer as string | undefined) ?? '',
    country: (item.country as string | undefined) ?? '',
  };
}

/** Data access for the `url-analytics` table. */
export class AnalyticsRepository {
  private get tableName(): string {
    return requireEnv('ANALYTICS_TABLE');
  }

  /**
   * Stores one click event. No condition is needed: the random suffix in `sk` makes each item unique.
   * @throws on DynamoDB errors.
   */
  async recordClick(event: AnalyticsEvent): Promise<void> {
    await docClient.send(new PutCommand({ TableName: this.tableName, Item: event }));
  }

  /**
   * Returns every click event for a code, oldest first.
   * Follows LastEvaluatedKey because a single Query returns at most 1 MB.
   * @returns an empty array when the code has no clicks.
   * @throws on DynamoDB errors.
   */
  async queryByCode(code: string): Promise<AnalyticsEvent[]> {
    const events: AnalyticsEvent[] = [];
    let startKey: Record<string, unknown> | undefined;

    do {
      const result = await docClient.send(
        new QueryCommand({
          TableName: this.tableName,
          KeyConditionExpression: 'pk = :pk',
          ExpressionAttributeValues: { ':pk': analyticsPk(code) },
          ...(startKey && { ExclusiveStartKey: startKey }),
        }),
      );
      for (const item of result.Items ?? []) events.push(toEvent(item));
      startKey = result.LastEvaluatedKey;
    } while (startKey);

    return events;
  }
}
