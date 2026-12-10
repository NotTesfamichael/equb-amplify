// Typecheck-only stand-in for the file Amplify generates at deploy time.
export const env = {} as {
  AWS_REGION: string;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_SESSION_TOKEN: string;
  AMPLIFY_DATA_GRAPHQL_ENDPOINT: string;
  AMPLIFY_DATA_DEFAULT_NAME: string;
  REMINDER_FROM: string;
  APP_URL: string;
  [key: string]: string;
};
