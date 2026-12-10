// Typecheck-only stand-in for the file Amplify generates at deploy time.
export const env = {} as {
  AWS_REGION: string;
  EQUB_RECEIPTS_BUCKET_NAME: string;
  RECEIPT_MODEL_ID: string;
  BEDROCK_REGION: string;
  [key: string]: string;
};
