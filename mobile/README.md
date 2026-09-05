# MyPriceLens mobile client

This Expo client uses the same MyPriceLens HTTP API as the web app. It contains
real product search, producer-exchange browsing, and passwordless OTP login;
there are no mock product or market records. Set `EXPO_PUBLIC_API_URL` to the
deployed web origin (for a physical device, do not use `127.0.0.1`).

```sh
npm install
npm run typecheck
npm start
```

The client is intentionally the later phase: push notifications, watchlists,
reports, cart, service requests, and exchange-order controls should be added
after the corresponding production web contracts are deployed and device E2E
coverage is available.
