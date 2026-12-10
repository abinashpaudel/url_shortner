# TASK-005: Implement DynamoDB LinkRepository

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Implement `LinkRepository` — the data access layer for the `url-links` DynamoDB table. This class wraps all DynamoDB operations for link records. All other layers (services, handlers) interact with DynamoDB exclusively through this repository.

**File**: `backend/src/repositories/LinkRepository.ts`

**Methods to implement:**

```typescript
class LinkRepository {
  async getByCode(code: string): Promise<LinkItem | null>
  async create(item: LinkItem): Promise<void>           // condition: code must not exist
  async delete(code: string): Promise<void>
  async incrementClickCount(code: string): Promise<void> // atomic ADD
}
```

**LinkItem type** (defined in `backend/src/types/link.ts`):
```typescript
interface LinkItem {
  code: string
  originalUrl: string
  createdAt: string
  expiresAt?: number          // Unix epoch seconds (DynamoDB TTL)
  managementTokenHash: string // SHA-256 hash — never the raw token
  clickCount: number
  creatorIpHash: string
  isCustomAlias: boolean
}
```

**Implementation notes:**
- Use `@aws-sdk/lib-dynamodb` (`DynamoDBDocumentClient`) — not the low-level client
- Table name read from `process.env.LINKS_TABLE`
- `create()` uses a `ConditionExpression: 'attribute_not_exists(code)'` to prevent overwrites
- If the condition fails (item exists), throw a typed `ConditionalCheckFailedException` error that the service layer can catch
- `incrementClickCount()` uses `UpdateExpression: 'ADD clickCount :inc'` with `ExpressionAttributeValues: { ':inc': 1 }`
- DynamoDB client instantiated once (module-level singleton, not per-request)

---

## Acceptance Criteria

- [ ] All four methods implemented and exported
- [ ] `getByCode` returns `null` (not throws) when item does not exist
- [ ] `create` throws a recognisable error when item already exists (alias/code collision)
- [ ] `incrementClickCount` does not read the current count — uses atomic `ADD`
- [ ] Table name comes from environment variable, not hardcoded
- [ ] DynamoDB client is a module-level singleton
- [ ] `LinkItem` type is defined in `src/types/link.ts` and imported (not redefined)
- [ ] No `any` types
- [ ] All methods have JSDoc comments explaining their purpose and error behaviour

---

## Unit Tests to Write

**File**: `backend/src/__tests__/repositories/LinkRepository.test.ts`

Unit tests mock the DynamoDB DocumentClient — no real DynamoDB connection.

```
Describe: LinkRepository

  getByCode:
    ✓ returns LinkItem when DynamoDB returns an item
    ✓ returns null when DynamoDB returns no item (undefined Item)
    ✓ maps all DynamoDB attributes correctly to LinkItem fields
    ✓ propagates unexpected DynamoDB errors (non-NotFound)

  create:
    ✓ calls PutCommand with correct TableName and Item
    ✓ includes ConditionExpression: 'attribute_not_exists(code)'
    ✓ throws typed error when ConditionalCheckFailedException received
    ✓ does not throw on successful put

  delete:
    ✓ calls DeleteCommand with correct TableName and Key
    ✓ does not throw on successful delete
    ✓ propagates unexpected DynamoDB errors

  incrementClickCount:
    ✓ calls UpdateCommand with ADD expression (not SET)
    ✓ ExpressionAttributeValues contains { ':inc': 1 }
    ✓ does not throw on success
    ✓ propagates unexpected DynamoDB errors

  Configuration:
    ✓ uses process.env.LINKS_TABLE as table name
    ✓ DynamoDB client is not re-instantiated on each method call
```

> **Note**: Integration tests for real DynamoDB behaviour are in TASK-029.
