/**
 * The server barrel.
 *
 * The service is the piece that turns a library into a service. It is
 * SEPARATE from the renderer, so a consumer who only wants to render
 * a form does not carry a server - and so the renderer stays
 * publishable to a static host.
 *
 * The service is deliberately small. It serves the studio, serves the
 * published forms, and receives the submissions. Everything else -
 * accounts, tenants, a database - is not here yet, and the seams for
 * it are.
 */

export {
  createMemoryStore,
  createSubmissionStore,
  DEFAULT_NAMESPACE,
  storePath,
  type StoredSubmission,
  type SubmissionStore,
  type SubmissionStoreOptions,
} from './submission-store.js';

export {
  defaultServiceOptions,
  parseSubmission,
  resolveWithin,
  setPath,
  startService,
  type Service,
  type ServiceOptions,
} from './service.js';

export {
  createFilePublisher,
  createMemoryPublisher,
  type Publisher,
} from './publisher.js';

export { publishedForms } from './cli.js';
