import { PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import type { AnalyticsEvent } from '../../types/analytics';

const mockSend = jest.fn();

jest.mock('@aws-sdk/lib-dynamodb', () => ({
  ...jest.requireActual('@aws-sdk/lib-dynamodb'),
  DynamoDBDocumentClient: {
    from: (): { send: (command: unknown) => unknown } => ({
      send: (command: unknown): unknown => mockSend(command),
    }),
  },
}));

import { AnalyticsRepository, analyticsPk } from '../../repositories/AnalyticsRepository';

function event(overrides: Partial<AnalyticsEvent> = {}): AnalyticsEvent {
  return {
    pk: 'LINK#abc123',
    sk: 'CLICK#2024-12-10T10:00:00.000Z#xK9pQr',
    timestamp: '2024-12-10T10:00:00.000Z',
    ipHash: 'a'.repeat(64),
    userAgent: 'Mozilla/5.0',
    deviceType: 'desktop',
    referrer: 'https://twitter.com',
    country: 'US',
    ...overrides,
  };
}

function queryCall(index: number): QueryCommand {
  return mockSend.mock.calls[index]?.[0] as QueryCommand;
}

describe('AnalyticsRepository', () => {
  let repo: AnalyticsRepository;

  beforeEach(() => {
    mockSend.mockReset();
    process.env.ANALYTICS_TABLE = 'url-analytics-test';
    repo = new AnalyticsRepository();
  });

  afterEach(() => {
    delete process.env.ANALYTICS_TABLE;
  });

  describe('analyticsPk', () => {
    it('builds "LINK#{code}"', () => {
      expect(analyticsPk('abc123')).toBe('LINK#abc123');
    });
  });

  describe('recordClick', () => {
    it('sends a PutCommand to the analytics table', async () => {
      mockSend.mockResolvedValue({});
      await repo.recordClick(event());
      const command = mockSend.mock.calls[0]?.[0] as PutCommand;
      expect(command).toBeInstanceOf(PutCommand);
      expect(command.input.TableName).toBe('url-analytics-test');
    });

    it('stores every AnalyticsEvent field unchanged', async () => {
      mockSend.mockResolvedValue({});
      const e = event();
      await repo.recordClick(e);
      expect((mockSend.mock.calls[0]?.[0] as PutCommand).input.Item).toEqual(e);
    });

    it('uses no condition expression', async () => {
      mockSend.mockResolvedValue({});
      await repo.recordClick(event());
      expect((mockSend.mock.calls[0]?.[0] as PutCommand).input.ConditionExpression).toBeUndefined();
    });

    it('resolves on success', async () => {
      mockSend.mockResolvedValue({});
      await expect(repo.recordClick(event())).resolves.toBeUndefined();
    });

    it('propagates DynamoDB errors', async () => {
      mockSend.mockRejectedValue(new Error('boom'));
      await expect(repo.recordClick(event())).rejects.toThrow('boom');
    });
  });

  describe('queryByCode', () => {
    it('queries the analytics table with pk = "LINK#{code}"', async () => {
      mockSend.mockResolvedValue({ Items: [] });
      await repo.queryByCode('abc123');
      const command = queryCall(0);
      expect(command).toBeInstanceOf(QueryCommand);
      expect(command.input).toEqual({
        TableName: 'url-analytics-test',
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': 'LINK#abc123' },
      });
    });

    it('returns the events', async () => {
      const items = [event({ sk: 'CLICK#1' }), event({ sk: 'CLICK#2' })];
      mockSend.mockResolvedValue({ Items: items });
      await expect(repo.queryByCode('abc123')).resolves.toEqual(items);
    });

    it('returns an empty array when there are no items', async () => {
      mockSend.mockResolvedValue({ Items: [] });
      await expect(repo.queryByCode('abc123')).resolves.toEqual([]);
    });

    it('returns an empty array when Items is absent', async () => {
      mockSend.mockResolvedValue({});
      await expect(repo.queryByCode('abc123')).resolves.toEqual([]);
    });

    it('follows LastEvaluatedKey to the next page', async () => {
      const lastKey = { pk: 'LINK#abc123', sk: 'CLICK#1' };
      mockSend
        .mockResolvedValueOnce({ Items: [event({ sk: 'CLICK#1' })], LastEvaluatedKey: lastKey })
        .mockResolvedValueOnce({ Items: [event({ sk: 'CLICK#2' })] });
      await repo.queryByCode('abc123');
      expect(mockSend).toHaveBeenCalledTimes(2);
      expect(queryCall(1).input.ExclusiveStartKey).toEqual(lastKey);
    });

    it('does not send ExclusiveStartKey on the first page', async () => {
      mockSend.mockResolvedValue({ Items: [] });
      await repo.queryByCode('abc123');
      expect(queryCall(0).input).not.toHaveProperty('ExclusiveStartKey');
    });

    it('combines all pages into a single array, in order', async () => {
      mockSend
        .mockResolvedValueOnce({ Items: [event({ sk: 'CLICK#1' })], LastEvaluatedKey: { k: 1 } })
        .mockResolvedValueOnce({ Items: [event({ sk: 'CLICK#2' })], LastEvaluatedKey: { k: 2 } })
        .mockResolvedValueOnce({ Items: [event({ sk: 'CLICK#3' })] });
      const result = await repo.queryByCode('abc123');
      expect(result.map((e) => e.sk)).toEqual(['CLICK#1', 'CLICK#2', 'CLICK#3']);
    });

    it('stops when LastEvaluatedKey is absent', async () => {
      mockSend.mockResolvedValue({ Items: [event()] });
      await repo.queryByCode('abc123');
      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('maps only known attributes and defaults missing optional strings to ""', async () => {
      mockSend.mockResolvedValue({
        Items: [
          {
            pk: 'LINK#abc123',
            sk: 'CLICK#1',
            timestamp: '2024-12-10T10:00:00.000Z',
            ipHash: 'h',
            deviceType: 'bot',
            extra: 'ignored',
          },
        ],
      });
      await expect(repo.queryByCode('abc123')).resolves.toEqual([
        {
          pk: 'LINK#abc123',
          sk: 'CLICK#1',
          timestamp: '2024-12-10T10:00:00.000Z',
          ipHash: 'h',
          userAgent: '',
          deviceType: 'bot',
          referrer: '',
          country: '',
        },
      ]);
    });

    it('propagates DynamoDB errors', async () => {
      mockSend.mockRejectedValue(new Error('boom'));
      await expect(repo.queryByCode('abc123')).rejects.toThrow('boom');
    });
  });

  describe('configuration', () => {
    it('reads the table name from ANALYTICS_TABLE', async () => {
      process.env.ANALYTICS_TABLE = 'other-table';
      mockSend.mockResolvedValue({ Items: [] });
      await repo.queryByCode('abc123');
      expect(queryCall(0).input.TableName).toBe('other-table');
    });

    it('fails clearly when ANALYTICS_TABLE is not set', async () => {
      delete process.env.ANALYTICS_TABLE;
      await expect(repo.queryByCode('abc123')).rejects.toThrow('ANALYTICS_TABLE');
      expect(mockSend).not.toHaveBeenCalled();
    });
  });
});
