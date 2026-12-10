import { defineStorage } from '@aws-amplify/backend';
import { readReceipt } from '../functions/read-receipt/resource';

// Receipts live under receipts/<identity id>/<random uuid>.<ext>.
// The uploader can write and delete their own; any signed-in user can read a
// receipt if they know its key (keys are random and only shown to members of
// the same equb), so the organizer can check it.
export const storage = defineStorage({
  name: 'equbReceipts',
  access: (allow) => ({
    'receipts/{entity_id}/*': [
      allow.entity('identity').to(['read', 'write', 'delete']),
      allow.authenticated.to(['read']),
      allow.resource(readReceipt).to(['read']),
    ],
  }),
});
