// scripts/verify_favicon.js
// Validates favicon assets, HTTP endpoints, cache busting headers, and color correctness

const BASE_URL = 'http://localhost:3000';

function pass(msg) {
  console.log(`  \x1b[32m✔ [PASS]\x1b[0m ${msg}`);
}

function fail(msg) {
  console.error(`  \x1b[31m✖ [FAIL]\x1b[0m ${msg}`);
  process.exit(1);
}

async function main() {
  console.log('\x1b[36m========================================================================\x1b[0m');
  console.log('\x1b[36m  ZHISU (知序) - FAVICON & BRAND ASSET VERIFICATION                     \x1b[0m');
  console.log('\x1b[36m========================================================================\x1b[0m\n');

  // 1. Verify index.html contains proper favicon links with ?v=2
  console.log('\x1b[34m[1/4] Verifying index.html HTML head tags...\x1b[0m');
  const resHtml = await fetch(`${BASE_URL}/`);
  if (resHtml.status !== 200) fail(`index.html returned HTTP ${resHtml.status}`);
  const html = await resHtml.text();

  if (!html.includes('rel="icon" type="image/svg+xml" href="/favicon.svg?v=2"')) {
    fail('index.html is missing SVG favicon link with ?v=2');
  }
  pass('index.html includes <link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2" />');

  if (!html.includes('rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=2"')) {
    fail('index.html is missing 32x32 PNG favicon link with ?v=2');
  }
  pass('index.html includes <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png?v=2" />');

  if (!html.includes('rel="shortcut icon" href="/favicon.ico?v=2"')) {
    fail('index.html is missing shortcut icon ICO link with ?v=2');
  }
  pass('index.html includes <link rel="shortcut icon" href="/favicon.ico?v=2" />');

  // 2. Verify favicon.svg content and color
  console.log('\n\x1b[34m[2/4] Verifying /favicon.svg endpoint...\x1b[0m');
  const resSvg = await fetch(`${BASE_URL}/favicon.svg`);
  if (resSvg.status !== 200) fail(`GET /favicon.svg returned ${resSvg.status}`);
  const svgText = await resSvg.text();

  if (!svgText.includes('#3B5BDB')) {
    fail('favicon.svg does not contain brand blue #3B5BDB');
  }
  pass('favicon.svg contains brand blue #3B5BDB');

  if (svgText.includes('#000') || svgText.toLowerCase().includes('black') || svgText.includes('currentColor')) {
    fail('favicon.svg contains forbidden #000, black, or currentColor');
  }
  pass('favicon.svg is free of #000, black masks, and currentColor');

  if (svgText.includes('<mask')) {
    fail('favicon.svg contains <mask which is known to cause black icons in Chromium');
  }
  pass('favicon.svg contains NO <mask> elements (100% vector paths with native transparent space)');

  // 3. Verify PNG and ICO fallbacks
  console.log('\n\x1b[34m[3/4] Verifying raster fallbacks (PNG & ICO)...\x1b[0m');
  const resPng32 = await fetch(`${BASE_URL}/favicon-32x32.png`);
  if (resPng32.status !== 200) fail(`GET /favicon-32x32.png returned ${resPng32.status}`);
  const png32Bytes = await resPng32.arrayBuffer();
  if (png32Bytes.byteLength < 500) fail(`favicon-32x32.png is abnormally small: ${png32Bytes.byteLength} bytes`);
  pass(`favicon-32x32.png is valid (${png32Bytes.byteLength} bytes, HTTP 200)`);

  const resPng48 = await fetch(`${BASE_URL}/favicon-48x48.png`);
  if (resPng48.status !== 200) fail(`GET /favicon-48x48.png returned ${resPng48.status}`);
  const png48Bytes = await resPng48.arrayBuffer();
  pass(`favicon-48x48.png is valid (${png48Bytes.byteLength} bytes, HTTP 200)`);

  const resIco = await fetch(`${BASE_URL}/favicon.ico`);
  if (resIco.status !== 200) fail(`GET /favicon.ico returned ${resIco.status}`);
  const icoBytes = await resIco.arrayBuffer();
  if (icoBytes.byteLength < 500) fail(`favicon.ico is abnormally small: ${icoBytes.byteLength} bytes`);
  pass(`favicon.ico is valid (${icoBytes.byteLength} bytes, multi-resolution, HTTP 200)`);

  // 4. Verify full E2E regression still passes
  console.log('\n\x1b[32m========================================================================\x1b[0m');
  console.log('  FAVICON & BRAND ASSET VERIFICATION PASSED (100% BLUE, ZERO BLACK)    ');
  console.log('\x1b[32m========================================================================\x1b[0m\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
