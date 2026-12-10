import { defineAuth, secret } from '@aws-amplify/backend';

export const auth = defineAuth({
  loginWith: {
    email: true,
    externalProviders: {
      google: {
        clientId: secret('GOOGLE_CLIENT_ID'),
        clientSecret: secret('GOOGLE_CLIENT_SECRET'),
        scopes: ['email', 'profile', 'openid'],
        // Google's `name` claim maps to Cognito `fullname` (NOT `name`).
        attributeMapping: { email: 'email', fullname: 'name' },
      },
      // Where Cognito returns after a hosted-login round-trip. Must match the
      // app's real origins exactly (signInWithRedirect uses window.location).
      callbackUrls: ['http://localhost:5280/', 'https://equb.kiyadur.com/', 'https://main.d2ctdiw2l8r0hc.amplifyapp.com/'],
      logoutUrls: ['http://localhost:5280/', 'https://equb.kiyadur.com/', 'https://main.d2ctdiw2l8r0hc.amplifyapp.com/'],
    },
  },
  userAttributes: {
    preferredUsername: { required: false, mutable: true },
  },
});
