# Decisions

- **One set of screens, two data sources.** The live app and the demo share every component through the `Store` interface, so the demo cannot drift from the product.
- **The demo never calls the AI.** A public page that spends a free quota would be easy to abuse. It shows one saved, labelled answer instead.
- **Files are read in the browser.** Only text reaches the server, so there is nothing to store, scan or delete.
- **Native `<dialog>`** instead of a dialog library: focus, Escape and focus return are built in.
- **Filters live in the address,** so a filtered list survives a refresh and can be shared.
- **Pages are rendered per request.** The security policy needs a new nonce each time, which rules out prerendered pages.
- **Browser tests run on the production build,** because the development server uses a looser security policy.
