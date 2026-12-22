import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache: every page is rendered per request and fetches its
// data in the browser, so there is no ISR or data cache to store.
export default defineCloudflareConfig({});
