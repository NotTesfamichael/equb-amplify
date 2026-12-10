import { defineFunction } from '@aws-amplify/backend';

export const readReceipt = defineFunction({
  name: 'read-receipt',
  entry: './handler.ts',
  timeoutSeconds: 60,
  memoryMB: 512,
  resourceGroupName: 'data',
  environment: {
    // Amazon Nova 2 Lite on Amazon Bedrock, through the US cross-region
    // inference profile (reads images, supports tool use).
    RECEIPT_MODEL_ID: 'us.amazon.nova-2-lite-v1:0',
    BEDROCK_REGION: 'us-east-1',
  },
});
