/**
 * The test setup.
 *
 * `@testing-library/react`'s automatic cleanup is not reliably registered
 * under this Vitest configuration, so the DOM accumulates across tests in a
 * file. Explicit cleanup makes each test start from an empty document —
 * without it, a query like `getByLabelText(/First Name/)` finds the field
 * from a PREVIOUS test's render and fails with "multiple elements found".
 */

import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
