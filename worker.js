export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // ============================================================
    // CONFIGURATION
    // ============================================================
    const GTM_CONTAINER_ID = env.GTM_CONTAINER_ID;

    // Google Tag Gateway measurement path
    const GTG_PATH = "/gtgdemo/";

    // ============================================================
    // DEBUG ENDPOINT (NEW)
    //
    // Returns raw diagnostic JSON: current configuration and an
    // independent check of Google Tag Gateway's service health.
    // This is additive -- it does not change the GTG proxy route
    // or the main website route below.
    // ============================================================
    if (url.pathname === "/_gtg_debug") {
      return handleDebug(request, GTM_CONTAINER_ID, GTG_PATH);
    }

    // ============================================================
    // GOOGLE TAG GATEWAY REQUEST
    // Successful GTG implementation:
    // /gtgdemo/?id=GTM-NNW92MMJ
    // The Worker receives the request first and forwards it to
    // Google's first-party tagging infrastructure.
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
  //
  // /gtgdemo/
  //
  // becomes:
  //
  // /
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
  // DIAGNOSTIC PROBE MODE (NEW)
  //
  // Purely additive: only triggers when the page's own diagnostic
  // script appends &_gtg_probe=1. Real GTM/browser traffic never
  // sets this param, so normal request handling below is untouched.
  // The probe param itself is stripped before forwarding upstream.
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
    // DEDICATED PROBE RESPONSE (NEW)
    //
    // Only returned when _gtg_probe=1 was set. Wraps the upstream
    // status in JSON so the diagnostic page can read it reliably,
    // instead of relying on browser visibility of proxied headers.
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
// DEBUG ENDPOINT (NEW)
//
// Returns configuration plus an independent Google Tag Gateway
// service-health check. Separate from the GTG proxy route above.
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
// GOOGLE TAG GATEWAY SERVICE HEALTH (NEW)
//
// Independent check of Google's Gateway service itself. This does
// NOT prove the website has GTG implemented -- it only confirms
// Google's endpoint is responding.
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

  <!-- Google Tag Manager -->
  <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
  new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
  j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
  'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
  })(window,document,'script','dataLayer','GTM-NNW92MMJ');</script>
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

    /* ============================================================
       NEW: extra sections for request flow, raw diagnostics,
       and GTG service health. Styled to match the existing card.
       ============================================================ */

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
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-NNW92MMJ"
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


      <!-- ======================================================
           NEW: GTG SERVICE HEALTH
           ====================================================== -->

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


      <!-- ======================================================
           NEW: RAW DIAGNOSTIC RESPONSE
           ====================================================== -->

      <div class="section">

        <div class="section-heading">
          Raw Diagnostic Response
        </div>

        <pre id="rawDiagnostic" class="raw">Loading...</pre>

      </div>


    </div>

  </div>


  <!-- ========================================================
       DETECTION LOGIC
       ======================================================== -->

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
        // Example:
        //
        // https://example.com/gtgdemo/?id=GTM-NNW92MMJ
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
    // UPDATE STATUS
    // ==========================================================

    function updateStatus() {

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


    // ==========================================================
    // NEW: RAW DIAGNOSTIC + HEALTH CHECK
    //
    // Runs independently of updateStatus() above. Fetches
    // /_gtg_debug (config + Google service health) and a probe
    // request through the GTG path itself (worker-confirmed
    // status), then renders both into the new sections.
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
