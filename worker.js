export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // ============================================================
    // CONFIGURATION
    // ============================================================

    // Set in Cloudflare (runtime Variables and Secrets), not in the repo
    const GTM_CONTAINER_ID = env.GTM_CONTAINER_ID;

    if (!GTM_CONTAINER_ID) {
      return new Response("Missing GTM_CONTAINER_ID", {
        status: 500,
        headers: { "content-type": "text/plain;charset=UTF-8" }
      });
    }

    // Google Tag Gateway measurement path
    const GTG_PATH = "/gtgdemo/";


    // ============================================================
    // DEBUG ENDPOINT
    // ============================================================

    if (url.pathname === "/_gtg_debug") {
      return handleDebug(request, GTM_CONTAINER_ID, GTG_PATH);
    }


    // ============================================================
    // GOOGLE TAG GATEWAY REQUEST
    // ============================================================

    if (
      url.pathname === GTG_PATH ||
      url.pathname.startsWith(GTG_PATH)
    ) {
      return handleGTGRequest(
        request,
        url,
        GTM_CONTAINER_ID,
        GTG_PATH
      );
    }


    // ============================================================
    // MAIN WEBSITE
    // ============================================================

    if (url.pathname === "/") {
      return new Response(
        buildHTML({
          hostname: url.hostname,
          gtmContainerId: GTM_CONTAINER_ID,
          gtgPath: GTG_PATH
        }),
        {
          status: 200,
          headers: {
            "content-type": "text/html;charset=UTF-8",
            "cache-control": "no-store"
          }
        }
      );
    }


    // ============================================================
    // 404
    // ============================================================

    return new Response(
      "Not Found",
      {
        status: 404,
        headers: {
          "content-type": "text/plain;charset=UTF-8"
        }
      }
    );
  }
};

// ============================================================
// GOOGLE TAG GATEWAY HANDLER
// ============================================================

async function handleGTGRequest(
  request,
  url,
  gtmContainerId,
  GTG_PATH
) {

  // ============================================================
  // GOOGLE GATEWAY ORIGIN
  // ============================================================

  const gatewayOrigin =
    "https://" +
    gtmContainerId.toLowerCase() +
    ".fps.goog";


  // ============================================================
  // REMOVE /gtgdemo FROM PATH
  // ============================================================

  const gatewayPath =
    url.pathname.replace(/^\/gtgdemo/, "") || "/";


  const gatewayUrl =
    new URL(
      gatewayOrigin +
      gatewayPath
    );


  // Preserve query parameters

  gatewayUrl.search =
    url.search;


  // ============================================================
  // DIAGNOSTIC PROBE MODE
  //
  // Only triggers when the page's own diagnostic script appends
  // &_gtg_probe=1. The probe param is stripped before forwarding.
  // ============================================================

  const isProbe =
    gatewayUrl.searchParams.get("_gtg_probe") === "1";

  gatewayUrl.searchParams.delete("_gtg_probe");


  // ============================================================
  // COPY REQUEST HEADERS
  // ============================================================

  const headers =
    new Headers(request.headers);


  headers.set(
    "Host",
    gtmContainerId.toLowerCase() +
    ".fps.goog"
  );


  // ============================================================
  // CLOUDFLARE GEO INFORMATION
  // ============================================================

  const cf =
    request.cf || {};

  if (cf.country) {
    headers.set(
      "X-Forwarded-Country",
      cf.country
    );
  }
  if (cf.regionCode) {
    headers.set(
      "X-Forwarded-Region",
      cf.regionCode
    );
  }
  if (
    cf.latitude !== undefined &&
    cf.longitude !== undefined
  ) {

    let geo =
      "latlong=" +
      cf.latitude +
      "," +
      cf.longitude;

    if (cf.city) {

      geo +=
        ";city=" +
        cf.city;
    }

    headers.set(
      "X-Forwarded-Geolocation",
      geo
    );

  }

  // ============================================================
  // FORWARD REQUEST TO GOOGLE
  // ============================================================
  try {
    const gatewayResponse =
      await fetch(
        gatewayUrl.toString(),
        {
          method: request.method,
          headers: headers,
          body:
            request.method === "GET" ||
            request.method === "HEAD"
              ? undefined
              : request.body
        }
      );
/*
    // ==========================================================
    // DEDICATED PROBE RESPONSE
    // ==========================================================
    if (isProbe) {
      return new Response(
        JSON.stringify(
          {
            probe: true,
            workerHandled: true,
            firstPartyPath: url.pathname,
            expectedFirstPartyPath: GTG_PATH,
            pathMatch:
              url.pathname === GTG_PATH ||
              url.pathname.startsWith(GTG_PATH),
            upstreamRequested: true,
            upstream: gatewayUrl.toString(),
            upstreamStatus: gatewayResponse.status,
            upstreamOk: gatewayResponse.ok
          },
          null,
          2
        ),
        {
          status: 200,
          headers: {
            "content-type": "application/json;charset=UTF-8",
            "cache-control": "no-store"
          }
        }
      );
    }
*/
    // ==========================================================
    // COPY RESPONSE HEADERS
    // ==========================================================
    const responseHeaders =
      new Headers(
        gatewayResponse.headers
      );

    // ==========================================================
    // DIAGNOSTIC HEADERS
    // ==========================================================
    responseHeaders.set(
      "X-GTG-Detected",
      "true"
    );
    responseHeaders.set(
      "X-GTG-Container",
      gtmContainerId
    );
    responseHeaders.set(
      "X-GTG-First-Party-Path",
      GTG_PATH
    );
    responseHeaders.set(
      "Cache-Control",
      "no-store"
    );

    return new Response(
      gatewayResponse.body,
      {
        status:
          gatewayResponse.status,
        statusText:
          gatewayResponse.statusText,
        headers:
          responseHeaders
      }
    );
  } catch (error) {
    if (isProbe) {

      return new Response(
        JSON.stringify(
          {
            probe: true,
            workerHandled: true,
            firstPartyPath: url.pathname,
            expectedFirstPartyPath: GTG_PATH,
            pathMatch:
              url.pathname === GTG_PATH ||
              url.pathname.startsWith(GTG_PATH),
            upstreamRequested: true,
            upstream: gatewayUrl.toString(),
            upstreamStatus: null,
            upstreamOk: false,
            error: error?.message || String(error)
          },
          null,
          2
        ),
        {
          status: 502,
          headers: {
            "content-type": "application/json;charset=UTF-8",
            "cache-control": "no-store"
          }
        }
      );

    }

    return new Response(
      "Google Tag Gateway request failed.",
      {
        status: 502,

        headers: {
          "content-type":
            "text/plain;charset=UTF-8",

          "cache-control":
            "no-store",

          "X-GTG-Detected":
            "true",

          "X-GTG-Error":
            "true"
        }
      }
    );

  }
}


// ============================================================
// DEBUG ENDPOINT
// ============================================================

async function handleDebug(request, gtmContainerId, GTG_PATH) {

  const url = new URL(request.url);

  const gatewayOrigin =
    "https://" +
    gtmContainerId.toLowerCase() +
    ".fps.goog";

  const gatewayValidation =
    await validateGateway(gatewayOrigin, GTG_PATH);

  const diagnostic = {
    timestamp: new Date().toISOString(),
    request: {
      method: request.method,
      url: request.url,
      cfRay: request.headers.get("CF-Ray") || null
    },
    configuration: {
      GTM_CONTAINER_ID: gtmContainerId,
      GTG_PATH,
      GTG_ORIGIN: gatewayOrigin,
      actualGTMEndpoint: url.origin + GTG_PATH + "?id=" + gtmContainerId
    },
    gatewayValidation
  };

  return new Response(JSON.stringify(diagnostic, null, 2), {
    status: 200,
    headers: {
      "content-type": "application/json;charset=UTF-8",
      "cache-control": "no-store"
    }
  });
}


// ============================================================
// GOOGLE TAG GATEWAY SERVICE HEALTH
// ============================================================

async function validateGateway(gatewayOrigin, GTG_PATH) {

  const healthPath =
    GTG_PATH.replace(/\/$/, "") + "/healthy";

  const routingUrl =
    gatewayOrigin + healthPath;

  const result = {
    service: "Google Tag Gateway",
    importantNote:
      "This checks Google's Gateway service itself. It does not prove that this website has GTG implemented.",
    routingHealth: {
      endpoint: healthPath,
      url: routingUrl,
      status: null,
      ok: false,
      response: null
    },
    healthy: false
  };

  try {

    const response = await fetch(routingUrl, {
      method: "GET",
      cache: "no-store"
    });

    const text = await response.text();

    result.routingHealth.status = response.status;
    result.routingHealth.ok =
      response.ok && text.trim().toLowerCase() === "ok";
    result.routingHealth.response = text.trim();

  } catch (error) {

    result.routingHealth.response =
      error?.message || String(error);

  }

  result.healthy = result.routingHealth.ok;

  return result;
}

// ============================================================
// BUILD WEBSITE
// ============================================================
function buildHTML({
  hostname,
  gtmContainerId,
  gtgPath
}) {

  return `
<!DOCTYPE html>

<html lang="en">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">

  <!-- GA4 request recorder. Must run before GTM so it can
       wrap sendBeacon / fetch / XHR and log every collect call.
       Matches both /g/collect (direct) and /g/c (Google Tag Gateway). -->
  <script>
    window.__ga4Hits = [];

    window.__isCollect = function (u) {
      u = String(u);
      return u.indexOf("/g/c?") !== -1 || u.indexOf("/g/collect") !== -1;
    };

    (function () {
      function record(kind, url, body) {
        try {
          var u = String(url);
          if (!window.__isCollect(u)) return;
          window.__ga4Hits.push({
            kind: kind,
            url: u,
            body: typeof body === "string" ? body : "",
            t: Math.round(performance.now())
          });
        } catch (e) {}
      }

      var origBeacon = navigator.sendBeacon;
      if (origBeacon) {
        navigator.sendBeacon = function (url, data) {
          record("sendBeacon", url, data);
          return origBeacon.apply(navigator, arguments);
        };
      }

      var origFetch = window.fetch;
      if (origFetch) {
        window.fetch = function (input, init) {
          record(
            "fetch",
            input && input.url ? input.url : input,
            init && init.body
          );
          return origFetch.apply(this, arguments);
        };
      }

      var origOpen = XMLHttpRequest.prototype.open;
      var origSend = XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open = function (method, url) {
        this.__ga4Url = url;
        return origOpen.apply(this, arguments);
      };
      XMLHttpRequest.prototype.send = function (body) {
        record("xhr", this.__ga4Url, body);
        return origSend.apply(this, arguments);
      };
    })();
  </script>

  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  })(window,document,'script','dataLayer','${gtmContainerId}');</script>
  <!-- End Google Tag Manager -->

  <title>
    In UI - Google Tag Gateway Implementation Demo
  </title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      padding: 40px 20px;
      font-family:
        -apple-system,
        BlinkMacSystemFont,
        "Segoe UI",
        Roboto,
        Helvetica,
        Arial,
        sans-serif;
      background: #f8f9fa;
      color: #202124;
    }
    .container {
      max-width: 820px;
      margin: 40px auto;
    }
    .card {
      background: #ffffff;
      border: 1px solid #dadce0;
      border-radius: 16px;
      padding: 40px;
      box-shadow:
        0 2px 8px rgba(0,0,0,.06);
    }
    .status {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      margin-bottom: 24px;
    }
    .status.checking {
      background: #f1f3f4;
      color: #5f6368;
    }
    .status.success {
      background: #e6f4ea;
      color: #137333;
    }
    .status.failed {
      background: #fce8e6;
      color: #c5221f;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: currentColor;
    }

    h1 {
      margin: 0 0 12px;
      font-size: 32px;
      line-height: 1.2;
    }
    .description {
      margin: 0 0 32px;
      color: #5f6368;
      font-size: 16px;
      line-height: 1.6;
    }
    .result {
      padding: 20px;
      border-radius: 12px;
      margin-bottom: 32px;
    }
    .result.checking {
      background: #f1f3f4;
    }
    .result.success {
      background: #e6f4ea;
    }
    .result.failed {
      background: #fce8e6;
    }
    .result-title {
      margin-bottom: 8px;
      font-size: 14px;
      font-weight: 600;
    }
    .result-message {
      font-size: 15px;
      line-height: 1.5;
    }
    .details {
      border-top: 1px solid #dadce0;
      padding-top: 12px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 24px;
      padding: 14px 0;
      border-bottom: 1px solid #f1f3f4;
    }
    .label {
      color: #5f6368;
      font-size: 14px;
    }
    .value {
      max-width: 60%;
      text-align: right;
      word-break: break-all;
      font-family: monospace;
      font-size: 13px;
    }
    .detected {
      color: #137333;
      font-weight: 600;
    }
    .not-detected {
      color: #c5221f;
      font-weight: 600;
    }
    .checking-text {
      color: #5f6368;
      font-weight: 600;
    }
    .footer {
      margin-top: 24px;
      text-align: center;
      color: #80868b;
      font-size: 12px;
    }

    code {
      background: #f1f3f4;
      padding: 2px 5px;
      border-radius: 4px;
      font-family: monospace;
    }

    .section {
      margin-top: 32px;
      padding-top: 24px;
      border-top: 1px solid #dadce0;
    }
    .section-heading {
      font-size: 13px;
      font-weight: 700;
      letter-spacing: .04em;
      text-transform: uppercase;
      color: #5f6368;
      margin-bottom: 16px;
    }
    .flow {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-family: monospace;
      font-size: 13px;
    }
    .flow-step {
      background: #f1f3f4;
      border: 1px solid #dadce0;
      border-radius: 8px;
      padding: 8px 12px;
    }
    .flow-arrow {
      color: #80868b;
    }

    pre.raw {
      background: #202124;
      color: #e8eaed;
      padding: 16px;
      border-radius: 10px;
      overflow: auto;
      max-height: 360px;
      font-size: 12px;
      line-height: 1.6;
    }
    .health-pill {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
    }
    .health-pill.pass {
      background: #e6f4ea;
      color: #137333;
    }
    .health-pill.fail {
      background: #fce8e6;
      color: #c5221f;
    }
    .health-pill.pending {
      background: #f1f3f4;
      color: #5f6368;
    }

    @media (max-width: 600px) {
      .card {
        padding: 24px;
      }

      h1 {
        font-size: 26px;
      }
      .row {
        align-items: flex-start;
      }
      .value {
        max-width: 55%;
      }
    }
  </style>
</head>

<body>
  <!-- Google Tag Manager (noscript) -->
  <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtmContainerId}"
  height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
  <!-- End Google Tag Manager (noscript) -->

  <!-- ========================================================
       PAGE
       ======================================================== -->
  <div class="container">
    <div class="card">

      <!-- STATUS -->
      <div
        id="statusBadge"
        class="status checking"
      >
        <span class="dot"></span>
        <span id="statusBadgeText">
          CHECKING
        </span>
      </div>

      <!-- TITLE -->
      <h1 id="statusTitle">
        Checking implementation...
      </h1>

      <p
        id="statusDescription"
        class="description"
      >
        Checking Google Tag Manager and
        Google Tag Gateway requests.
      </p>

      <!-- RESULT -->
      <div
        id="result"
        class="result checking"
      >
        <div class="result-title">
          Google Tag Gateway
        </div>

        <div
          id="resultMessage"
          class="result-message"
        >
          Waiting for tag requests...
        </div>
      </div>

      <!-- DETAILS -->
      <div class="details">

        <!-- GTM -->
        <div class="row">
          <span class="label">
            Google Tag Manager
          </span>

          <span
            id="gtmStatus"
            class="value checking-text"
          >
            CHECKING
          </span>
        </div>

        <!-- GTM ID -->
        <div class="row">
          <span class="label">
            GTM Container ID
          </span>

          <span
            id="gtmContainer"
            class="value"
          >
            Detecting...
          </span>
        </div>

        <!-- GTG -->
        <div class="row">
          <span class="label">
            Google Tag Gateway
          </span>

          <span
            id="gtgStatus"
            class="value checking-text"
          >
            CHECKING
          </span>
        </div>

        <!-- GTG PATH -->
        <div class="row">
          <span class="label">
            First-Party Serving Path
          </span>

          <span
            id="gtgPath"
            class="value"
          >
            ${gtgPath}
          </span>
        </div>

        <!-- WEBSITE -->
        <div class="row">
          <span class="label">
            Website
          </span>

          <span class="value">
            ${escapeHtml(hostname)}
          </span>
        </div>
      </div>

      <!-- GTG SERVICE HEALTH -->
      <div class="section">

        <div class="section-heading">
          Google Gateway Service Health
        </div>

        <p class="description" style="margin-bottom:12px;font-size:14px;">
          Independent check of Google's Gateway service. This does
          <strong>not</strong> confirm this website is using it --
          only that Google's endpoint is responding.
        </p>

        <span id="healthPill" class="health-pill pending">
          CHECKING...
        </span>
      </div>

      <!-- RAW DIAGNOSTIC RESPONSE -->
      <div class="section">
        <div class="section-heading">
          Raw Diagnostic Response
        </div>
        <pre id="rawDiagnostic" class="raw">Loading...</pre>
      </div>

      <!-- DIAGNOSTIC EVENT REQUEST -->
      <div class="section">
        <div class="section-heading">
          Diagnostic Event Request (gtg_diagnostic)
        </div>

        <div class="row">
          <span class="label">Route</span>
          <span id="pvRoute" class="value checking-text">CHECKING</span>
        </div>
        <div class="row">
          <span class="label">Event pushed to dataLayer</span>
          <span id="pvPushed" class="value checking-text">WAITING FOR GTG</span>
        </div>
        <div class="row">
          <span class="label">Captured via</span>
          <span id="pvVia" class="value">-</span>
        </div>
        <div class="row">
          <span class="label">Collect requests seen</span>
          <span id="pvSeen" class="value">0</span>
        </div>
        <div class="row">
          <span class="label">Host</span>
          <span id="pvHost" class="value">-</span>
        </div>
        <div class="row">
          <span class="label">Path</span>
          <span id="pvPath" class="value">-</span>
        </div>

        <div class="section-heading" style="margin-top:16px;">
          Request URL
        </div>
        <pre id="pvUrl" class="raw">Waiting for gtg_diagnostic event...</pre>

        <div class="section-heading" style="margin-top:16px;">
          Parsed Parameters
        </div>
        <pre id="pvParams" class="raw">Waiting for gtg_diagnostic event...</pre>
      </div>
    </div>
  </div>

  <script>

    // ==========================================================
    // GTM DETECTION
    // ==========================================================
    function detectGTM() {
      const resources =
        performance.getEntriesByType("resource");

      let detectedId = null;

      let googleRequest = false;

      let firstPartyRequest = false;

      for (
        const resource of resources
      ) {
        const resourceUrl =
          resource.name;

        // ------------------------------------------------------
        // DIRECT GOOGLE GTM
        // ------------------------------------------------------
        if (
          resourceUrl.includes(
            "www.googletagmanager.com/gtm.js"
          )
        ) {
          googleRequest = true;

          try {
            const parsed =
              new URL(resourceUrl);

            const id =
              parsed.searchParams.get("id");

            if (
              id &&
              /^GTM-[A-Z0-9]+$/i.test(id)
            ) {
              detectedId =
                id.toUpperCase();
            }
          } catch (error) {}
        }

        // ------------------------------------------------------
        // FIRST-PARTY GTG
        //
        // Example: https://example.com/gtgdemo/?id=GTM-XXXXXXX
        // ------------------------------------------------------
        if (
          resourceUrl.includes(
            window.location.origin +
            "${gtgPath}"
          )
        ) {
          firstPartyRequest = true;

          try {
            const parsed =
              new URL(resourceUrl);

            const id =
              parsed.searchParams.get("id");

            if (
              id &&
              /^GTM-[A-Z0-9]+$/i.test(id)
            ) {
              detectedId =
                id.toUpperCase();
            }
          } catch (error) {}
        }
      }

      return {
        detectedId,
        googleRequest,
        firstPartyRequest
      };
    }

    // ==========================================================
    // DIAGNOSTIC EVENT (GATED ON GTG)
    //
    // After window load, poll until a request to the first-party
    // GTG path is observed, then push the event once. If GTG is
    // not seen within the wait window, the event is never pushed
    // and the section shows SKIPPED.
    //
    // Requires a GTM Custom Event trigger (gtg_diagnostic) and a
    // GA4 Event tag named gtg_diagnostic in the container.
    // ==========================================================
    const DIAGNOSTIC_EVENT = "gtg_diagnostic";
    const GTG_WAIT_MS = 8000;
    const GTG_POLL_MS = 250;

    window.__diagSent = false;
    window.__diagSkipped = false;

    function pushDiagnosticEvent() {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: DIAGNOSTIC_EVENT });
      window.__diagSent = true;

      const pushed = document.getElementById("pvPushed");
      pushed.textContent = "YES";
      pushed.className = "value detected";
    }

    function markDiagnosticSkipped() {
      window.__diagSkipped = true;

      const pushed = document.getElementById("pvPushed");
      pushed.textContent = "NO (GTG NOT DETECTED)";
      pushed.className = "value not-detected";

      document.getElementById("pvUrl").textContent =
        "Not sent: Google Tag Gateway was not detected.";
      document.getElementById("pvParams").textContent =
        "Not sent: Google Tag Gateway was not detected.";

      const route = document.getElementById("pvRoute");
      route.textContent = "SKIPPED (GTG NOT DETECTED)";
      route.className = "value not-detected";
    }

    function waitForGTGThenFire() {
      const started = Date.now();

      const timer = setInterval(function () {
        if (window.__diagSent) {
          clearInterval(timer);
          return;
        }

        if (detectGTM().firstPartyRequest) {
          clearInterval(timer);
          pushDiagnosticEvent();
          return;
        }

        if (Date.now() - started > GTG_WAIT_MS) {
          clearInterval(timer);
          markDiagnosticSkipped();
        }
      }, GTG_POLL_MS);
    }

    window.addEventListener("load", function () {
      setTimeout(waitForGTGThenFire, 500);
    });

    // ==========================================================
    // DIAGNOSTIC EVENT REQUEST DETECTION
    //
    // Sources, in order: the recorder in <head> (sendBeacon,
    // fetch, XHR), then Resource Timing as a fallback for image
    // beacons and anything the recorder missed.
    // Collect endpoint is /g/collect direct, /g/c through GTG.
    // ==========================================================
    function detectDiagnosticRequest() {
      if (window.__diagSkipped) {
        return;
      }

      const candidates = [];

      (window.__ga4Hits || []).forEach(function (h) {
        candidates.push({ via: h.kind, url: h.url, body: h.body || "" });
      });

      performance.getEntriesByType("resource").forEach(function (r) {
        if (window.__isCollect(r.name)) {
          candidates.push({
            via: "resource-timing (" + r.initiatorType + ")",
            url: r.name,
            body: ""
          });
        }
      });

      let hit = null;
      for (const c of candidates) {
        let inUrl = false;
        try {
          inUrl = new URL(c.url, window.location.href)
            .searchParams.get("en") === DIAGNOSTIC_EVENT;
        } catch (e) {}
        const inBody = /(^|[&\\n])en=gtg_diagnostic(&|$|\\n)/.test(c.body);
        if (inUrl || inBody) {
          hit = c;
          break;
        }
      }

      const route = document.getElementById("pvRoute");
      const via = document.getElementById("pvVia");
      const seen = document.getElementById("pvSeen");
      const host = document.getElementById("pvHost");
      const path = document.getElementById("pvPath");
      const urlEl = document.getElementById("pvUrl");
      const paramsEl = document.getElementById("pvParams");

      seen.textContent = String(candidates.length);

      if (!hit) {
        if (window.__diagSent) {
          route.textContent = "NOT FOUND";
          route.className = "value not-detected";
        } else {
          route.textContent = "WAITING FOR GTG";
          route.className = "value checking-text";
        }
        return;
      }

      const u = new URL(hit.url, window.location.href);
      const firstParty =
        u.host === window.location.host &&
        u.pathname.indexOf("${gtgPath}") === 0;

      route.textContent = firstParty
        ? "FIRST-PARTY (GTG)"
        : "DIRECT TO GOOGLE";
      route.className = "value " + (firstParty ? "detected" : "not-detected");

      via.textContent = hit.via;
      host.textContent = u.host;
      path.textContent = u.pathname;
      urlEl.textContent = u.toString();

      const params = {};
      u.searchParams.forEach(function (v, k) { params[k] = v; });
      if (hit.body) {
        params._body = hit.body;
      }
      paramsEl.textContent = JSON.stringify(params, null, 2);
    }

    // ==========================================================
    // UPDATE STATUS
    // ==========================================================
    function updateStatus() {
      detectDiagnosticRequest();

      const gtm =
        detectGTM();

      // ========================================================
      // GTM STATUS
      // ========================================================
      const gtmStatus =
        document.getElementById(
          "gtmStatus"
        );

      const gtmContainer =
        document.getElementById(
          "gtmContainer"
        );

      if (
        gtm.googleRequest ||
        gtm.firstPartyRequest
      ) {
        gtmStatus.textContent =
          "DETECTED";
        gtmStatus.className =
          "value detected";
      } else {
        gtmStatus.textContent =
          "NOT DETECTED";
        gtmStatus.className =
          "value not-detected";
      }

      if (gtm.detectedId) {
        gtmContainer.textContent =
          gtm.detectedId;
      } else {
        gtmContainer.textContent =
          "NOT DETECTED";
      }

      // ========================================================
      // GTG STATUS
      // ========================================================
      const gtgStatus =
        document.getElementById(
          "gtgStatus"
        );

      if (gtm.firstPartyRequest) {
        gtgStatus.textContent =
          "DETECTED";

        gtgStatus.className =
          "value detected";
      } else {
        gtgStatus.textContent =
          "NOT DETECTED";

        gtgStatus.className =
          "value not-detected";
      }

      // ========================================================
      // OVERALL RESULT
      // ========================================================
      const statusBadge =
        document.getElementById(
          "statusBadge"
        );

      const statusBadgeText =
        document.getElementById(
          "statusBadgeText"
        );

      const statusTitle =
        document.getElementById(
          "statusTitle"
        );

      const statusDescription =
        document.getElementById(
          "statusDescription"
        );

      const result =
        document.getElementById(
          "result"
        );

      const resultMessage =
        document.getElementById(
          "resultMessage"
        );

      // ========================================================
      // SUCCESS
      // ========================================================
      if (gtm.firstPartyRequest) {

        statusBadge.className =
          "status success";

        statusBadgeText.textContent =
          "GTG DETECTED";

        statusTitle.textContent =
          "IMPLEMENTATION SUCCESSFUL";

        statusDescription.textContent =
          "Google Tag Manager is being requested through the first-party Google Tag Gateway path.";

        result.className =
          "result success";

        resultMessage.innerHTML =
          "<strong>Success.</strong> " +
          "The GTM request was observed through " +
          "<code>" +
          "${gtgPath}" +
          "</code> " +
          "on the first-party domain.";

        return;
      }

      // ========================================================
      // FAILED
      // ========================================================
      if (gtm.googleRequest) {
        statusBadge.className =
          "status failed";

        statusBadgeText.textContent =
          "GTG NOT DETECTED";

        statusTitle.textContent =
          "IMPLEMENTATION FAILED";

        statusDescription.textContent =
          "Google Tag Manager is installed, but the GTM script is being requested directly from Google's domain.";

        result.className =
          "result failed";

        resultMessage.innerHTML =
          "<strong>Failed.</strong> " +
          "GTM is working, but Google Tag Gateway is not being used. " +
          "The GTM request went directly to " +
          "<code>www.googletagmanager.com</code>.";

        return;
      }

      // ========================================================
      // WAITING
      // ========================================================
      statusBadge.className =
        "status checking";

      statusBadgeText.textContent =
        "CHECKING";

      statusTitle.textContent =
        "CHECKING IMPLEMENTATION";

      statusDescription.textContent =
        "Waiting for Google Tag Manager requests to appear.";

      result.className =
        "result checking";

      resultMessage.textContent =
        "Waiting for tag requests...";
    }

    // ==========================================================
    // RUN DETECTION
    // ==========================================================
    setTimeout(
      updateStatus,
      500
    );

    setTimeout(
      updateStatus,
      1500
    );

    setTimeout(
      updateStatus,
      3000
    );

    setTimeout(
      updateStatus,
      5000
    );

    // Keep polling for the diagnostic event for 20s, since the
    // GA4 event tag can fire after GTM loads (consent, triggers,
    // slow network)
    const pvTimer = setInterval(detectDiagnosticRequest, 1000);
    setTimeout(function () { clearInterval(pvTimer); }, 20000);

    // ==========================================================
    // RAW DIAGNOSTIC + HEALTH CHECK
    // ==========================================================

    async function loadDiagnostics() {
      const rawEl =
        document.getElementById("rawDiagnostic");

      const healthPill =
        document.getElementById("healthPill");

      try {
        const debugResponse =
          await fetch("/_gtg_debug?t=" + Date.now(), { cache: "no-store" });

        const debugData =
          await debugResponse.json();

        const probeUrl =
          "${gtgPath}?id=" +
          encodeURIComponent("${gtmContainerId}") +
          "&_gtg_probe=1&t=" +
          Date.now();

        const probeResponse =
          await fetch(probeUrl, { cache: "no-store" });

        let probeData;

        const contentType =
          probeResponse.headers.get("content-type") || "";

        if (contentType.includes("application/json")) {
          probeData = await probeResponse.json();
        } else {
          probeData = {
            workerHandled: false,
            error: "Probe did not return JSON (content-type: " + contentType + ")"
          };
        }

        // Health pill
        const healthy =
          debugData.gatewayValidation &&
          debugData.gatewayValidation.healthy;

        healthPill.textContent =
          healthy ? "GOOGLE GATEWAY SERVICE HEALTHY" : "HEALTH CHECK FAILED";

        healthPill.className =
          "health-pill " + (healthy ? "pass" : "fail");

        // Raw diagnostic
        rawEl.textContent =
          JSON.stringify(
            { workerDiagnostic: debugData, probe: probeData },
            null,
            2
          );
      } catch (error) {
        healthPill.textContent = "HEALTH CHECK FAILED";
        healthPill.className = "health-pill fail";
        rawEl.textContent =
          JSON.stringify({ error: error && error.message || String(error) }, null, 2);
      }
    }
    loadDiagnostics();
  </script>
</body>
</html>
`;
}

// ============================================================
// HTML ESCAPING
// ============================================================
function escapeHtml(value) {
  return String(value)
    .replace(
      /&/g,
      "&amp;"
    )
    .replace(
      /</g,
      "&lt;"
    )
    .replace(
      />/g,
      "&gt;"
    )
    .replace(
      /"/g,
      "&quot;"
    )
    .replace(
      /'/g,
      "&#039;"
    );
}
