# TASK-027: Implement ShortenForm and ResultCard (Home Page)

**Scenario**: Frontend  
**Depends On**: TASK-026  
**Estimated Effort**: 3 hours  
**Status**: ✅ Complete

---

## Description

Implement the Home page (`/`) — the primary user-facing interface for creating short links. The page contains the shorten form and the result card shown after a successful creation.

**Files:**
- `frontend/src/pages/HomePage.tsx`
- `frontend/src/components/ShortenForm/ShortenForm.tsx`
- `frontend/src/components/ShortenForm/UrlInput.tsx`
- `frontend/src/components/ShortenForm/AliasInput.tsx`
- `frontend/src/components/ShortenForm/ExpiryPicker.tsx`
- `frontend/src/components/ResultCard/ResultCard.tsx`
- `frontend/src/components/ResultCard/CopyButton.tsx`
- `frontend/src/components/ResultCard/TokenDisplay.tsx`

**ShortenForm behaviour:**
1. URL input (required) — with client-side pre-validation (non-empty, starts with http/https)
2. Custom alias input (optional) — with character count display
3. Expiry datetime picker (optional) — `datetime-local` input, `min` attribute set to now
4. Submit button — disabled while loading
5. On submit: call `useCreateLink` mutation
6. On success: pass result to `ResultCard`, clear form
7. On error: display `ErrorMessage` with the `ApiError` message

**ResultCard behaviour:**
- Displays the full short URL
- `CopyButton`: copies short URL to clipboard, shows ✓ for 2 seconds then resets
- `TokenDisplay`: shows the management token with a prominent "⚠️ Save this token — it will not be shown again" warning. Token is in a monospace input field (read-only) with its own copy button.
- Shows original URL, creation date, expiry date (if set)
- "View Analytics" link → navigates to `/analytics/{code}` (passes token via React Router state, NOT URL)

**Security note for TokenDisplay:**
- Token must NOT be put in the URL
- Token must NOT be stored in localStorage
- Token lives in React component state only
- User is clearly warned they must save it externally

---

## Implementation Notes

- **Expiry is converted from local time to ISO 8601 UTC** before it is sent; `datetime-local` has no timezone and the API requires one.
- **Added an "Already have a short link?" box** (`ExistingLinkForm`) that accepts a code or a full short URL and opens its analytics page. End users need a way back to a link created earlier.
- The token is passed to the analytics page in React Router state. Tests check that it never appears in the URL, any `href`, `localStorage` or `sessionStorage`.

## Acceptance Criteria

- [x] Home page renders at `/`
- [x] Form submits to `useCreateLink` with correct payload
- [x] Submit button disabled during loading
- [x] ResultCard shown after successful creation with all fields
- [x] Short URL displayed and copyable
- [x] Management token displayed with copy button and warning
- [x] Management token is NOT in the URL bar
- [x] "View Analytics" navigates to `/analytics/{code}` and passes token via router state
- [x] Form error state displays `ApiError.message`
- [x] Expiry picker `min` is set to current datetime (can't pick past expiry)
- [x] No `any` types

---

## Unit Tests to Write

**File**: `frontend/src/__tests__/components/ShortenForm.test.tsx`

Use Vitest + React Testing Library.

```
Describe: ShortenForm

  Rendering:
    ✓ renders URL input field
    ✓ renders optional alias field
    ✓ renders optional expiry picker
    ✓ renders submit button

  Validation:
    ✓ submit button is disabled when URL is empty
    ✓ shows error when URL does not start with http/https

  Submission:
    ✓ calls useCreateLink with url on submit
    ✓ includes customAlias when filled in
    ✓ includes expiresAt when filled in
    ✓ submit button is disabled while mutation is loading
    ✓ shows error message when mutation fails

Describe: ResultCard

  ✓ displays short URL
  ✓ displays management token
  ✓ token is in a read-only input, not plain text
  ✓ shows "Save this token" warning text
  ✓ CopyButton copies short URL to clipboard
  ✓ CopyButton shows success indicator after copy
  ✓ "View Analytics" link is present
  ✓ management token is NOT present in any href attribute
```
