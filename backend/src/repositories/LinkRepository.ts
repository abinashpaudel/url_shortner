import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { LinkItem } from '../types/link';
import { docClient, requireEnv } from './dynamoClient';

/** Thrown by `create` when an item with the same code already exists. */
export class LinkAlreadyExistsError extends Error {
  constructor(public readonly code: string) {
    super(`A link with code "${code}" already exists`);
    this.name = 'LinkAlreadyExistsError';
  }
}

function isConditionalCheckFailed(err: unknown): boolean {
  return (
    err instanceof ConditionalCheckFailedException ||
    (err instanceof Error && err.name === 'ConditionalCheckFailedException')
  );
}

/** Data access for the `url-links` table. */
export class LinkRepository {
  private get tableName(): string {
    return requireEnv('LINKS_TABLE');
  }

  /**
   * Fetches a link by code.
   * @returns the link, or null if it does not exist.
   * @throws on unexpected DynamoDB errors (they are not swallowed).
   */
  async getByCode(code: string): Promise<LinkItem | null> {
    const result = await docClient.send(
      new GetCommand({ TableName: this.tableName, Key: { code } }),
    );
    if (!result.Item) return null;

    const item = result.Item;
    return {
      code: item.code as string,
      originalUrl: item.originalUrl as string,
      createdAt: item.createdAt as string,
      ...(item.expiresAt !== undefined && { expiresAt: item.expiresAt as number }),
      managementTokenHash: item.managementTokenHash as string,
      clickCount: item.clickCount as number,
      creatorIpHash: item.creatorIpHash as string,
      isCustomAlias: item.isCustomAlias as boolean,
    };
  }

  /**
   * Stores a new link. Never overwrites an existing item.
   * @throws LinkAlreadyExistsError if the code is already taken.
   * @throws on unexpected DynamoDB errors.
   */
  async create(item: LinkItem): Promise<void> {
    try {
      await docClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: item,
          ConditionExpression: 'attribute_not_exists(code)',
        }),
      );
    } catch (err) {
      if (isConditionalCheckFailed(err)) throw new LinkAlreadyExistsError(item.code);
      throw err;
    }
  }

  /**
   * Deletes a link. Deleting a code that does not exist is not an error.
   * @throws on unexpected DynamoDB errors.
   */
  async delete(code: string): Promise<void> {
    await docClient.send(new DeleteCommand({ TableName: this.tableName, Key: { code } }));
  }

  /**
   * Atomically adds 1 to the link's click counter (no read-modify-write).
   * If the link no longer exists (for example it was deleted while a redirect was in flight),
   * this is a no-op rather than creating a stray item that holds only a counter.
   * @throws on unexpected DynamoDB errors.
   */
  async incrementClickCount(code: string): Promise<void> {
    try {
      await docClient.send(
        new UpdateCommand({
          TableName: this.tableName,
          Key: { code },
          UpdateExpression: 'ADD clickCount :inc',
          ConditionExpression: 'attribute_exists(code)',
          ExpressionAttributeValues: { ':inc': 1 },
        }),
      );
    } catch (err) {
      if (isConditionalCheckFailed(err)) return;
      throw err;
    }
  }
}
