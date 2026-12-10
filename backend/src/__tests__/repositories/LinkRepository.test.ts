import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { DeleteCommand, GetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { LinkItem } from '../../types/link';

// Variables referenced inside jest.mock factories must be prefixed with "mock".
const mockSend = jest.fn();
const mockFromCalls: unknown[][] = [];

jest.mock('@aws-sdk/lib-dynamodb', () => ({
  ...jest.requireActual('@aws-sdk/lib-dynamodb'),
  DynamoDBDocumentClient: {
    from: (...args: unknown[]): { send: (command: unknown) => unknown } => {
      mockFromCalls.push(args);
      return { send: (command: unknown): unknown => mockSend(command) };
    },
  },
}));

import { LinkAlreadyExistsError, LinkRepository } from '../../repositories/LinkRepository';

const sampleItem: LinkItem = {
  code: 'abc123',
  originalUrl: 'https://example.com/path?q=1',
  createdAt: '2024-12-10T10:00:00.000Z',
  expiresAt: 1893456000,
  managementTokenHash: 'a'.repeat(64),
  clickCount: 0,
  creatorIpHash: 'b'.repeat(64),
  isCustomAlias: false,
};

function conditionalCheckFailed(): ConditionalCheckFailedException {
  return new ConditionalCheckFailedException({
    message: 'The conditional request failed',
    $metadata: {},
  });
}

describe('LinkRepository', () => {
  let repo: LinkRepository;

  beforeEach(() => {
    mockSend.mockReset();
    process.env.LINKS_TABLE = 'url-links-test';
    repo = new LinkRepository();
  });

  afterEach(() => {
    delete process.env.LINKS_TABLE;
  });

  describe('getByCode', () => {
    it('returns the LinkItem when DynamoDB returns an item', async () => {
      mockSend.mockResolvedValue({ Item: { ...sampleItem } });
      await expect(repo.getByCode('abc123')).resolves.toEqual(sampleItem);
    });

    it('sends a GetCommand with the table name and key', async () => {
      mockSend.mockResolvedValue({});
      await repo.getByCode('abc123');
      const command = mockSend.mock.calls[0]?.[0] as GetCommand;
      expect(command).toBeInstanceOf(GetCommand);
      expect(command.input).toEqual({ TableName: 'url-links-test', Key: { code: 'abc123' } });
    });

    it('returns null when no item exists', async () => {
      mockSend.mockResolvedValue({});
      await expect(repo.getByCode('missing')).resolves.toBeNull();
    });

    it('omits expiresAt when the item has none', async () => {
      const withoutExpiry: Partial<LinkItem> = { ...sampleItem };
      delete withoutExpiry.expiresAt;
      mockSend.mockResolvedValue({ Item: withoutExpiry });
      const result = await repo.getByCode('abc123');
      expect(result).toEqual(withoutExpiry);
      expect(result).not.toHaveProperty('expiresAt');
    });

    it('maps only known attributes (ignores extra DynamoDB attributes)', async () => {
      mockSend.mockResolvedValue({ Item: { ...sampleItem, somethingElse: 'x' } });
      await expect(repo.getByCode('abc123')).resolves.not.toHaveProperty('somethingElse');
    });

    it('propagates unexpected DynamoDB errors', async () => {
      mockSend.mockRejectedValue(new Error('ProvisionedThroughputExceeded'));
      await expect(repo.getByCode('abc123')).rejects.toThrow('ProvisionedThroughputExceeded');
    });
  });

  describe('create', () => {
    it('sends a PutCommand with the table name and item', async () => {
      mockSend.mockResolvedValue({});
      await repo.create(sampleItem);
      const command = mockSend.mock.calls[0]?.[0] as PutCommand;
      expect(command).toBeInstanceOf(PutCommand);
      expect(command.input.TableName).toBe('url-links-test');
      expect(command.input.Item).toEqual(sampleItem);
    });

    it('includes ConditionExpression attribute_not_exists(code)', async () => {
      mockSend.mockResolvedValue({});
      await repo.create(sampleItem);
      const command = mockSend.mock.calls[0]?.[0] as PutCommand;
      expect(command.input.ConditionExpression).toBe('attribute_not_exists(code)');
    });

    it('resolves on success', async () => {
      mockSend.mockResolvedValue({});
      await expect(repo.create(sampleItem)).resolves.toBeUndefined();
    });

    it('throws LinkAlreadyExistsError when the condition fails', async () => {
      mockSend.mockRejectedValue(conditionalCheckFailed());
      const promise = repo.create(sampleItem);
      await expect(promise).rejects.toBeInstanceOf(LinkAlreadyExistsError);
      await expect(promise).rejects.toMatchObject({ code: 'abc123' });
    });

    it('propagates other DynamoDB errors unchanged', async () => {
      mockSend.mockRejectedValue(new Error('boom'));
      await expect(repo.create(sampleItem)).rejects.toThrow('boom');
    });
  });

  describe('delete', () => {
    it('sends a DeleteCommand with the table name and key', async () => {
      mockSend.mockResolvedValue({});
      await repo.delete('abc123');
      const command = mockSend.mock.calls[0]?.[0] as DeleteCommand;
      expect(command).toBeInstanceOf(DeleteCommand);
      expect(command.input).toEqual({ TableName: 'url-links-test', Key: { code: 'abc123' } });
    });

    it('resolves on success', async () => {
      mockSend.mockResolvedValue({});
      await expect(repo.delete('abc123')).resolves.toBeUndefined();
    });

    it('propagates unexpected DynamoDB errors', async () => {
      mockSend.mockRejectedValue(new Error('boom'));
      await expect(repo.delete('abc123')).rejects.toThrow('boom');
    });
  });

  describe('incrementClickCount', () => {
    it('uses an atomic ADD expression (not SET)', async () => {
      mockSend.mockResolvedValue({});
      await repo.incrementClickCount('abc123');
      const command = mockSend.mock.calls[0]?.[0] as UpdateCommand;
      expect(command).toBeInstanceOf(UpdateCommand);
      expect(command.input.UpdateExpression).toBe('ADD clickCount :inc');
      expect(command.input.UpdateExpression).not.toMatch(/SET/i);
    });

    it('increments by exactly 1', async () => {
      mockSend.mockResolvedValue({});
      await repo.incrementClickCount('abc123');
      const command = mockSend.mock.calls[0]?.[0] as UpdateCommand;
      expect(command.input.ExpressionAttributeValues).toEqual({ ':inc': 1 });
    });

    it('targets the correct table and key', async () => {
      mockSend.mockResolvedValue({});
      await repo.incrementClickCount('abc123');
      const command = mockSend.mock.calls[0]?.[0] as UpdateCommand;
      expect(command.input.TableName).toBe('url-links-test');
      expect(command.input.Key).toEqual({ code: 'abc123' });
    });

    it('does not read the current count first (single DynamoDB call)', async () => {
      mockSend.mockResolvedValue({});
      await repo.incrementClickCount('abc123');
      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('requires the link to exist so it cannot create a stray item', async () => {
      mockSend.mockResolvedValue({});
      await repo.incrementClickCount('abc123');
      const command = mockSend.mock.calls[0]?.[0] as UpdateCommand;
      expect(command.input.ConditionExpression).toBe('attribute_exists(code)');
    });

    it('is a no-op (does not throw) when the link no longer exists', async () => {
      mockSend.mockRejectedValue(conditionalCheckFailed());
      await expect(repo.incrementClickCount('gone')).resolves.toBeUndefined();
    });

    it('propagates unexpected DynamoDB errors', async () => {
      mockSend.mockRejectedValue(new Error('boom'));
      await expect(repo.incrementClickCount('abc123')).rejects.toThrow('boom');
    });
  });

  describe('configuration', () => {
    it('reads the table name from process.env.LINKS_TABLE', async () => {
      process.env.LINKS_TABLE = 'some-other-table';
      mockSend.mockResolvedValue({});
      await repo.getByCode('abc123');
      const command = mockSend.mock.calls[0]?.[0] as GetCommand;
      expect(command.input.TableName).toBe('some-other-table');
    });

    it('throws a clear error when LINKS_TABLE is not set', async () => {
      delete process.env.LINKS_TABLE;
      await expect(repo.getByCode('abc123')).rejects.toThrow('LINKS_TABLE');
      expect(mockSend).not.toHaveBeenCalled();
    });

    it('creates the DynamoDB document client once, not per call', async () => {
      mockSend.mockResolvedValue({});
      await repo.getByCode('a');
      await repo.create(sampleItem);
      await repo.delete('a');
      await repo.incrementClickCount('a');
      expect(mockFromCalls).toHaveLength(1);
    });

    it('configures the client to drop undefined values', () => {
      const options = mockFromCalls[0]?.[1] as {
        marshallOptions?: { removeUndefinedValues?: boolean };
      };
      expect(options.marshallOptions?.removeUndefinedValues).toBe(true);
    });
  });
});
