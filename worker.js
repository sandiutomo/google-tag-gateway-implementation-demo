export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    // ============================================================
    // CONFIGURATION
    // ============================================================

    const GTM_CONTAINER_ID = "GTM-NNW92MMJ";

    // Google Tag Gateway measurement path
    const GTG_PATH = "/gtgdemo/";


    // ============================================================
    // GOOGLE TAG GATEWAY REQUEST
    //
    // Successful GTG implementation:
    //
    // /gtgdemo/?id=GTM-NNW92MMJ
    //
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
        GTM_CONTAINER_ID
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
  gtmContainerId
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

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  >


  <!-- ========================================================
       GOOGLE TAG MANAGER
       
       The browser loads GTM directly from Google.
       This represents the failed GTG implementation.
       ======================================================== -->

  <script>

    (function(w,d,s,l,i){

      w[l]=w[l]||[];

      w[l].push({
        'gtm.start': new Date().getTime(),
        event:'gtm.js'
      });

      var f =
        d.getElementsByTagName(s)[0];

      var j =
        d.createElement(s);

      var dl =
        l != 'dataLayer'
          ? '&l=' + l
          : '';

      j.async = true;

      j.src =
        'https://www.googletagmanager.com/gtm.js?id='
        + i
        + dl;

      f.parentNode.insertBefore(j,f);

    })(
      window,
      document,
      'script',
      'dataLayer',
      '${gtmContainerId}'
    );

  </script>

  <!-- End Google Tag Manager -->


  <title>
    Google Tag Gateway Demo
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


  <!-- ========================================================
       GOOGLE TAG MANAGER NOSCRIPT
       ======================================================== -->

  <noscript>

    <iframe
      src="https://www.googletagmanager.com/ns.html?id=${gtmContainerId}"
      height="0"
      width="0"
      style="display:none;visibility:hidden">
    </iframe>

  </noscript>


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


      <div class="footer">
        Google Tag Gateway · Cloudflare Workers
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
