import { createAuthClient } from "better-auth/react";
import { twoFactorClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  plugins: [
    twoFactorClient({
      // Password was right but the account has 2FA: ask for the code on its own page.
      onTwoFactorRedirect() {
        const next = new URLSearchParams(window.location.search).get("next");
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- runs inside the auth client, outside React
        window.location.href = `/login/verify${next ? `?next=${encodeURIComponent(next)}` : ""}`;
      },
    }),
  ],
});
