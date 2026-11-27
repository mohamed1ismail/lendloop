// Clerk as the Convex auth provider. CLERK_JWT_ISSUER_DOMAIN is the
// "Issuer" URL from the Clerk JWT template named "convex"
// (e.g. https://your-clerk-domain.clerk.accounts.dev), set with:
//   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://...
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
