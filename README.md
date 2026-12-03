# Google Tag Gateway Demo

A small Cloudflare Worker that serves a diagnostic page for checking whether [Google Tag Gateway](https://developers.google.com/tag-platform/tag-manager/gateway/setup-guide) (GTG) is actually working on a site. It loads Google Tag Manager, watches the network requests the browser makes, and tells you plainly whether tag traffic goes through your first-party path or straight to Google.


## What the page checks

- **GTM and GTG status.** Looks at the browser's resource timing entries. A request to `<your origin><GTG_PATH>` means GTG is in use. A request straight to `www.googletagmanager.com/gtm.js` with no first-party request means GTM works but GTG does not.
- **Gateway service health.** Calls Google's gateway endpoint for your container (`<container>.fps.goog/<path>/healthy`). This only proves Google's side is up. It does not prove your site uses it.
- **Diagnostic event.** Fires a custom `gtg_diagnostic` event and captures the resulting GA4 collect request, so you can see the exact URL, host, path and parameters it went out on.

## Routes

| Route | Purpose |
| --- | --- |
| `/` | The diagnostic page |
| `<GTG_PATH>*` | Proxies to `https://<container-id>.fps.goog`, adds geo headers from Cloudflare, tags the response with `X-GTG-*` headers |
| `/_gtg_debug` | JSON with the current config and the gateway health check |
| anything else | 404 |

## Good to know

- **The collect endpoint differs.** Direct GA4 traffic goes to `/g/collect`. Through GTG it goes to `/g/c`, for example `/gtgdemo/ag/g/c?...`. The page matches both.
- **Request capture starts before GTM.** A small recorder in `<head>` wraps `sendBeacon`, `fetch` and `XMLHttpRequest` before the GTM snippet runs, then resource timing is used as a fallback.
- **Detection relies on resource timing.** If GTG responds slowly past the wait window, the event is skipped even though GTG works. Raise `GTG_WAIT_MS`.
- **Only the diagnostic event is gated.** The container's other GA4 events, including the normal `page_view`, fire regardless of GTG status.
- **The probe response is commented out.** The block in `handleGTGRequest` that returns JSON for `_gtg_probe=1` requests is disabled, so the Raw Diagnostic section shows `Probe did not return JSON` for the probe half. Uncomment it to get the probe output back.
- **`/_gtg_debug` is public.** It returns the container ID and config to anyone. Add a token check if you want it gated.
- **Ad blockers** can drop the GA4 request, which looks like `NOT FOUND` even though GTM loaded.


## Files

```
worker.js        The Worker: routes, GTG proxy, debug endpoint, and the diagnostic page
wrangler.jsonc   Worker name, entry point, compatibility date, keep_vars
```

[![Sandi Utomo](https://img.shields.io/badge/Made%20by-Sandi%20Utomo%20😎-5A6AE8?style=flat-square&logo=github&logoColor=white)](https://github.com/sandiutomo)
[![Sandi Utomo](https://img.shields.io/badge/LinkedIn-Sandi%20Utomo-0A66C2?style=flat-square&logo=linkedin&logoColor=white)](https://www.linkedin.com/in/sandiutomo/)
