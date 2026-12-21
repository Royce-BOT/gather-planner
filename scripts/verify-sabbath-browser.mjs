// Uses installed Chrome and its DevTools protocol; no browser package or live account.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile, mkdir, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const output = path.join(root, 'artifacts', 'sabbath-qa');
await mkdir(output, { recursive: true });
const profile = await mkdtemp(path.join(tmpdir(), 'gather-browser-'));
const fixture = await readFile(
  new URL('../tests/fixtures/sabbath-browser.js', import.meta.url),
  'utf8',
);
const browserPath =
  process.env.GATHER_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
await access(browserPath);
const server = await createServer({
  root,
  server: { host: '127.0.0.1', port: 0 },
  plugins: [
    {
      name: 'sabbath-qa-fixture',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          // Plain scripts execute before Vite's deferred module entry.
          return html.replace('</body>', `<script>${fixture}</script></body>`);
        },
      },
    },
  ],
});
let browser, ws;
const failures = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}`;
  browser = spawn(
    browserPath,
    [
      '--headless=new',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { windowsHide: true, stdio: 'ignore' },
  );
  let port;
  for (let i = 0; i < 100; i++) {
    try {
      port = (await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      break;
    } catch {
      await sleep(100);
    }
  }
  assert.ok(port, 'Chrome started with a disposable profile');
  const info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      clearTimeout(request.timer);
      pending.delete(message.id);
      message.error
        ? request.reject(Error(message.error.message))
        : request.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown')
      failures.push(
        message.params.exceptionDetails.exception?.description ||
          message.params.exceptionDetails.text,
      );
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error(`CDP timeout: ${method}`));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const target = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: true,
  });
  const cdp = (method, params) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const result = await cdp('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails)
      throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const waitFor = async (expression, label = expression, attempts = 100) => {
    for (let i = 0; i < attempts; i++) {
      if (await evaluate(expression)) return;
      await sleep(50);
    }
    throw Error(`Timed out: ${label}\n${await evaluate('document.body.innerText')}`);
  };
  const click = async (text, selector = 'button') => {
    if (selector === 'aside nav a') {
      if (['Volunteers', 'Participants'].includes(text)) {
        await click('People', 'aside nav a');
        await click(text, '.people-tabs a');
        return;
      }
      if (text === 'Service staffing') {
        await overview();
        await click('Sabbath School', '.sabbath-panel .program-name');
        await click('Staffing', '.service-sections a');
        return;
      }
      if (
        await evaluate(
          '(() => { const b = document.querySelector(".mobile-menu-button"); return b && getComputedStyle(b).display !== "none" && b.getAttribute("aria-expanded") === "false"; })()',
        )
      )
        await click('Menu', '.mobile-menu-button');
    }
    await evaluate(
      `(() => { const element = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.textContent.trim() === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)} || (${JSON.stringify(selector)} === 'aside nav a' && e.textContent.trim().endsWith(${JSON.stringify(text)})) || (['.service-sections a', '.people-tabs a'].includes(${JSON.stringify(selector)}) && e.textContent.trim().startsWith(${JSON.stringify(text)}))); if (!element) throw Error('Missing control: '+${JSON.stringify(text)}); element.click(); })()`,
    );
    await sleep(80);
  };
  const fill = async (name, value) => {
    await evaluate(
      `(() => { const e = document.querySelector('dialog[open] [name="${name}"]'); if (!e) throw Error('Missing field ${name}'); e.value = ${JSON.stringify(value)}; e.dispatchEvent(new Event('change', {bubbles:true})); })()`,
    );
  };
  const save = async () => {
    await click('Save changes', 'dialog[open] button');
    await waitFor('!document.querySelector("dialog[open]")');
  };
  const overview = async () => {
    await click('Overview', 'aside nav a');
    await waitFor('!!document.querySelector(".sabbath-panel")');
  };
  const sabbathText = () => evaluate('document.querySelector(".sabbath-panel").innerText');
  const screenshot = async (name) => {
    await evaluate('document.activeElement?.blur()');
    const result = await cdp('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
    });
    await writeFile(path.join(output, name), Buffer.from(result.data, 'base64'));
  };
  const writeDraft = async (value) => {
    await evaluate(`(() => {
      const input = document.querySelector('#service-comment-message');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
      input.dispatchEvent(new Event('input', {bubbles:true}));
    })()`);
    await sleep(80);
  };
  await cdp('Runtime.enable');
  await cdp('Page.enable');
  await cdp('Network.enable');
  await cdp('Network.setBlockedURLs', {
    urls: [
      'https://*.supabase.co/*',
      'https://cdn.jsdelivr.net/*',
      'https://fonts.googleapis.com/*',
      'https://fonts.gstatic.com/*',
    ],
  });
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await cdp('Page.navigate', { url });
  await waitFor('!!document.querySelector(".sabbath-panel")');
  assert.ok(
    !(await evaluate('document.querySelector("nav").innerText.includes("Ministry teams")')),
  );
  assert.ok(!(await evaluate('document.querySelector("nav").innerText.includes("Team schedule")')));
  await click('Volunteer schedule', 'aside nav a');
  assert.match(
    await evaluate('document.querySelector(".volunteer-schedule-list").innerText'),
    /No volunteer assignments planned/,
  );
  await click('Previous month');
  assert.match(
    await evaluate('document.querySelector(".volunteer-schedule-list").innerText'),
    /First Teacher/,
  );
  await click('Today');
  await overview();
  assert.match(await evaluate('document.querySelector("#content").innerText'), /December 5, 2026/);
  assert.match(await sabbathText(), /No programs planned/);
  await click('Plan this Sabbath');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=date]").value'),
    '2026-12-05',
  );
  await click('Close', 'dialog[open] button[aria-label=Close]');
  console.log('PASS: Saturday local date and empty-state date prefill');
  await click('Copy last Sabbath’s plan', '.sabbath-copy summary');
  // The weekly copy shortcut opens the existing copy flow, without a sidebar trip.
  await click('Copy Sabbath School', '.sabbath-copy button');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=date]").value'),
    '2026-12-05',
  );
  await save();
  await waitFor('!!document.querySelector(".program-workspace")');
  await overview();
  assert.match(await sabbathText(), /Teacher needed/);
  await click('Adult class · Teacher needed');
  await fill('member_id', 'teacher');
  await save();
  assert.equal(
    await evaluate(
      'document.querySelector(".service-sections [aria-current=page]").textContent.trim().startsWith("Staffing")',
    ),
    true,
  );
  await click('Change Adult class · Teacher');
  await fill('member_id', '');
  await save();
  await click('Assign Adult class · Teacher');
  await fill('member_id', 'teacher');
  await save();
  await screenshot('compact-desktop-staffing.png');
  const roleCount = await evaluate(
    'document.querySelectorAll(".assignments-panel .assignment-row").length',
  );
  await evaluate('document.querySelector(".role-overflow summary").focus()');
  await cdp('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
  });
  await cdp('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  assert.equal(await evaluate('document.querySelector(".role-overflow").open'), true);
  assert.ok(
    await evaluate(
      'document.activeElement.matches(":focus-visible") && getComputedStyle(document.activeElement).outlineStyle !== "none"',
    ),
  );
  await evaluate(
    'window.__sabbathTest.savedConfirm = window.confirm; window.confirm = () => false',
  );
  await click('Remove role', '.role-overflow[open] button');
  assert.equal(
    await evaluate('document.querySelectorAll(".assignments-panel .assignment-row").length'),
    roleCount,
  );
  await evaluate('window.confirm = window.__sabbathTest.savedConfirm');
  await overview();
  assert.match(await sabbathText(), /awaiting reply/);
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await click('My assignments', 'aside nav a');
  await click('Decline');
  await waitFor('document.querySelector(".my-assignments")?.innerText.includes("Declined")');
  await overview();
  assert.match(await sabbathText(), /Teacher needed/);
  await screenshot('overview-declined.png');
  await evaluate(
    '[...document.querySelectorAll(".sabbath-attention button")].find(b => b.textContent.startsWith("Adult class · Teacher needed")).click()',
  );
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=member_id]").value'),
    'teacher',
  );
  await click('Close', 'dialog[open] button[aria-label=Close]');
  await click('Change Adult class · Teacher');
  assert.ok(
    await evaluate(
      '[...document.querySelectorAll(".assignment-actions button")].every(b => b.getBoundingClientRect().height >= 44)',
    ),
  );
  await fill('member_id', 'replacement');
  await save();
  await click('Change Adult class · Teacher');
  await fill('member_id', '');
  await save();
  await click('Assign Adult class · Teacher');
  await fill('member_id', 'replacement');
  await save();
  assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'));
  await screenshot('compact-mobile-staffing.png');
  await overview();
  assert.match(await sabbathText(), /awaiting reply/);
  // Switch accounts through the same refresh identity check used by the app.
  await evaluate('window.__sabbathTest.actor = "replacement"; window.__sabbathTest.signIn()');
  await waitFor('!!document.querySelector(".sabbath-panel")');
  await click('My assignments', 'aside nav a');
  await click('Accept');
  await waitFor('document.querySelector(".my-assignments")?.innerText.includes("Confirmed")');
  await overview();
  assert.match(await sabbathText(), /All roles confirmed/);
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await screenshot('overview-confirmed.png');
  console.log(
    'PASS: copy last Sabbath, assign teacher, mobile decline, replacement, confirmation; Overview after every change',
  );

  await click('Volunteer schedule', 'aside nav a');
  const scheduleText = await evaluate(
    'document.querySelector(".volunteer-schedule-list").innerText',
  );
  assert.match(scheduleText, /Replacement Teacher/);
  assert.match(scheduleText, /Confirmed/);
  assert.ok(!scheduleText.includes('Legacy rehearsal'));
  await evaluate(
    '(() => { const select = document.querySelector("#schedule-volunteer"); select.value = "replacement"; select.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await waitFor('document.querySelectorAll(".volunteer-schedule-row").length === 1');
  await evaluate(
    '(() => { const select = document.querySelector("#schedule-status"); select.value = "declined"; select.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await waitFor('document.querySelectorAll(".volunteer-schedule-row").length === 0');
  await click('Clear filters');
  await evaluate(
    '(() => { const select = document.querySelector("#schedule-status"); select.value = "confirmed"; select.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await waitFor('document.querySelectorAll(".volunteer-schedule-row").length === 1');
  await click('Assign / update', '.volunteer-schedule-row button');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=member_id]").value'),
    'replacement',
  );
  await fill('arrival_time', '08:45');
  await save();
  await click('Volunteer schedule', 'aside nav a');
  assert.match(
    await evaluate('document.querySelector(".volunteer-schedule-list").innerText'),
    /Arrive at 08:45/,
  );
  await screenshot('volunteer-schedule.png');
  await click('Volunteers', 'aside nav a');
  assert.ok(
    !(await evaluate('document.querySelector("#content").innerText.includes("Ministry teams")')),
  );
  await click('Edit');
  assert.equal(
    await evaluate('!!document.querySelector("dialog[open] [name=ministry_team_ids]")'),
    false,
  );
  await fill('role', 'Teacher');
  await save();
  assert.deepEqual(await evaluate('window.__sabbathTest.planner.team[0].ministry_team_ids'), [
    'school',
  ]);
  assert.equal(
    await evaluate('window.__sabbathTest.planner.team_events[0].id'),
    'legacy-rehearsal',
  );
  await evaluate(
    '[...document.querySelectorAll(".card")].find(c => c.innerText.includes("Replacement Teacher")).querySelector("button").click()',
  );
  await waitFor('!!document.querySelector(".volunteer-schedule-panel")');
  assert.equal(
    await evaluate('document.querySelector("#schedule-volunteer").value'),
    'replacement',
  );
  await click('Service staffing', 'aside nav a');
  assert.match(
    await evaluate('document.querySelector("#content").innerText'),
    /All roles confirmed/,
  );
  await overview();
  await click('Sabbath School', '.sabbath-panel .program-name');
  assert.equal(await evaluate('!!document.querySelector(".comments-panel[open]")'), false);
  const internalProgram = await evaluate('document.querySelector(".program-workspace").innerText');
  assert.match(internalProgram, /09:05/);
  assert.match(internalProgram, /Replacement Teacher/);
  assert.match(internalProgram, /Open platform microphone/);
  assert.ok(!/Print leader|Leader.s copy|Print bulletin/.test(internalProgram));
  await click('Preview Bulletin', '.service-sections a');
  const previewText = await evaluate('document.querySelector(".bulletin-preview").innerText');
  assert.ok(
    !/PRIVATE|platform microphone|Replacement Teacher|202 555|first@example/.test(previewText),
  );
  assert.equal(
    await evaluate(
      '[...document.querySelectorAll("#content button")].filter(b => /Print|PDF/.test(b.textContent)).length',
    ),
    1,
  );
  await click('Print / Save as PDF');
  assert.equal(await evaluate('window.__sabbathTest.printCount'), 1);
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  const printText = await evaluate('document.querySelector(".print-bulletin").innerText');
  assert.match(printText, /Psalm 100/);
  assert.match(printText, /Hymn 10/);
  assert.ok(!/PRIVATE|platform microphone|Replacement Teacher/.test(printText));
  assert.equal(
    await evaluate('getComputedStyle(document.querySelector(".program-workspace")).display'),
    'none',
  );
  assert.ok(
    await evaluate(
      '["aside", "header", "footer"].every(s => getComputedStyle(document.querySelector(s)).display === "none")',
    ),
  );
  assert.ok(
    await evaluate(
      '[...document.querySelectorAll(".print-bulletin li")].every(e => getComputedStyle(e).breakInside === "avoid")',
    ),
  );
  const pdf = await cdp('Page.printToPDF', { printBackground: false, preferCSSPageSize: true });
  await writeFile(path.join(output, 'congregation-bulletin.pdf'), Buffer.from(pdf.data, 'base64'));
  await cdp('Emulation.setEmulatedMedia', { media: 'screen' });
  await screenshot('bulletin-preview.png');
  console.log(
    'PASS: volunteer schedule/calendar, month/person/status filters, assignment edits, directory shortcuts, and legacy-data preservation',
  );
  console.log(
    'PASS: internal Program timings/participants/cues; one public preview and print action; PDF privacy and print layout',
  );

  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await click('My assignments', 'aside nav a');
  assert.ok(
    await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
    'No page overflow at 390px',
  );
  assert.ok(
    await evaluate(
      '[...document.querySelectorAll(".reply-actions button")].every(b => b.getBoundingClientRect().height >= 44)',
    ),
    'Mobile reply targets are at least 44px',
  );
  await screenshot('mobile-assignments.png');
  await overview();
  assert.ok(
    await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
    'Overview has no mobile page overflow',
  );
  await screenshot('mobile-overview.png');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await click('Service planner', 'aside nav a');
  await click('Program templates', '.template-library summary');
  await evaluate('document.querySelector(".template-options button").click()');
  await waitFor('!!document.querySelector(".template-editor")');
  await evaluate(
    `(() => { const field = document.querySelector('.template-editor .form-grid input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, 'Custom Sabbath School'); field.dispatchEvent(new Event('input', {bubbles:true})); })()`,
  );
  await click('Save template');
  await waitFor('!document.querySelector(".template-editor")');
  await click('+ Plan a service');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=title]").value'),
    'Custom Sabbath School',
  );
  await fill('date', '2026-12-12');
  await fill('template_id', 'communion');
  await fill('template_id', 'sabbath-school');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=date]").value'),
    '2026-12-12',
  );
  await fill('date', '2026-12-05');
  await fill('time', '09:30');
  await save();
  await click('Add quarter resource');
  await fill('title', '2027 Q1');
  await fill('resource', 'Quarterly study resource');
  await save();
  await click('Weekly lesson');
  await fill('lesson_topic', 'Faith in daily life');
  await save();
  await click('Add class');
  await fill('name', 'Beginners');
  await fill('teacher', 'replacement');
  await save();
  const schoolText = await evaluate('document.querySelector(".school-panel").innerText');
  assert.match(schoolText, /2027 Q1/);
  assert.match(schoolText, /Faith in daily life/);
  assert.match(schoolText, /Beginners/);
  assert.match(schoolText, /Overlaps Sabbath School/);
  assert.equal(
    await evaluate(
      'window.__sabbathTest.planner.services.at(-1).assignments.filter(a => a.role === "Teacher").length',
    ),
    1,
  );
  await overview();
  assert.match(await sabbathText(), /Custom Sabbath School/);
  await click('Volunteers', 'aside nav a');
  await click('Edit');
  assert.equal(
    await evaluate('!!document.querySelector("dialog[open] [name=availability]")'),
    false,
  );
  assert.equal(
    await evaluate('!!document.querySelector("dialog[open] [name=serving_roles]")'),
    false,
  );
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=contact]").required'),
    true,
  );
  await click('Close', 'dialog[open] button[aria-label=Close]');
  await click('Participants', 'aside nav a');
  await click('+ Add participant');
  await fill('name', 'Test Participant');
  await fill('serving_roles', 'Speaker, Prayer leader');
  await fill('contact', '+1 202 555 0103');
  await fill('email', 'participant@example.invalid');
  await save();
  assert.match(
    await evaluate('document.querySelector("#content").innerText'),
    /Speaker, Prayer leader/,
  );
  assert.match(await evaluate('document.querySelector("#content").innerText'), /202 555 0103/);
  const participantId = await evaluate(
    'window.__sabbathTest.planner.team.find(p => p.name === "Test Participant").id',
  );
  await screenshot('participants-editor.png');
  await click('Volunteers', 'aside nav a');
  assert.ok(
    !(await evaluate('document.querySelector("#content").innerText.includes("Test Participant")')),
  );
  await evaluate(
    '[...[...document.querySelectorAll(".card")].find(c => c.innerText.includes("Replacement Teacher")).querySelectorAll("button")].find(b => b.textContent.trim() === "Move to Participants").click()',
  );
  await click('Participants', 'aside nav a');
  assert.match(
    await evaluate('document.querySelector("#content").innerText'),
    /Replacement Teacher/,
  );
  assert.ok(
    await evaluate(
      'window.__sabbathTest.planner.services.some(s => s.assignments.some(a => a.member_id === "replacement" && a.status === "confirmed"))',
    ),
  );
  await evaluate(
    '[...[...document.querySelectorAll(".card")].find(c => c.innerText.includes("Replacement Teacher")).querySelectorAll("button")].find(b => b.textContent.trim() === "Move to Volunteers").click()',
  );
  await overview();
  await click('Sabbath School', '.sabbath-panel .program-name');
  await click('Staffing', '.service-sections a');
  await click('Add required role');
  await fill('role', 'Speaker');
  await fill('member_id', participantId);
  await save();
  await evaluate(
    `window.__sabbathTest.actor = ${JSON.stringify(participantId)}; window.__sabbathTest.role = "viewer"; window.__sabbathTest.signIn()`,
  );
  await click('My assignments', 'aside nav a');
  await click('Accept');
  await waitFor('document.querySelector(".my-assignments")?.innerText.includes("Confirmed")');
  assert.ok(!(await evaluate('JSON.stringify(window.__sabbathTest.lastRead).includes("202 555")')));
  for (const route of ['Volunteers', 'Participants']) {
    await click(route, 'aside nav a');
    assert.ok(
      !(await evaluate('document.querySelector("#content").innerText.includes("Contact number")')),
    );
    assert.ok(
      !(await evaluate('document.querySelector("#content").innerText.includes("202 555")')),
    );
  }
  await screenshot('participants-viewer.png');
  await evaluate(
    '(() => { const OriginalBlob = window.Blob; window.Blob = class extends OriginalBlob { constructor(...args) { super(...args); window.__sabbathTest.exportedBlob = this; } }; })()',
  );
  await evaluate(
    '[...document.querySelectorAll("aside button")].find(b => b.textContent.includes("Export without contacts")).click()',
  );
  const viewerExport = await evaluate('window.__sabbathTest.exportedBlob.text()');
  assert.equal(JSON.parse(viewerExport).contacts_redacted, true);
  assert.ok(!viewerExport.includes('202 555'));
  await evaluate(
    'window.__sabbathTest.actor = "replacement"; window.__sabbathTest.role = "admin"; window.__sabbathTest.signIn()',
  );
  await click('Participants', 'aside nav a');
  assert.match(await evaluate('document.querySelector("#content").innerText'), /202 555 0103/);
  await evaluate(
    '[...document.querySelectorAll("aside button")].find(b => b.textContent.includes("Export backup")).click()',
  );
  assert.ok((await evaluate('window.__sabbathTest.exportedBlob.text()')).includes('202 555 0103'));
  const versionBeforeImport = await evaluate('window.__sabbathTest.version');
  await evaluate(
    `(() => { const input = document.querySelector('input[type=file]'); const transfer = new DataTransfer(); transfer.items.add(new File([${JSON.stringify(viewerExport)}], 'viewer-backup.json', {type:'application/json'})); input.files = transfer.files; input.dispatchEvent(new Event('change', {bubbles:true})); })()`,
  );
  await waitFor(
    'document.querySelector("#toast")?.innerText.includes("viewer export omits contact numbers")',
  );
  assert.equal(await evaluate('window.__sabbathTest.version'), versionBeforeImport);
  console.log(
    'PASS: participant custom roles, contact fields, moves retaining assignments, and participant viewer confirmations',
  );
  console.log(
    'PASS: editor/admin contact visibility, viewer UI/RPC/export redaction, and blocked redacted restores',
  );
  for (const width of [360, 768]) {
    await cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height: 900,
      deviceScaleFactor: 1,
      mobile: width < 650,
    });
    for (const route of [
      'Overview',
      'Service planner',
      'Volunteers',
      'Participants',
      'Volunteer schedule',
      'Service staffing',
      'My assignments',
    ]) {
      await click(route, 'aside nav a');
      assert.ok(
        await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
        `${route} has no page overflow at ${width}px`,
      );
    }
    await overview();
    await click('Sabbath School', '.sabbath-panel .program-name');
    for (const section of ['Program', 'Staffing', 'Preview Bulletin']) {
      await click(section, '.service-sections a');
      assert.ok(
        await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),
        `${section} fits ${width}px`,
      );
    }
    if (width === 360) await screenshot('mobile-service-bulletin.png');
  }
  console.log(
    'PASS: template customization/new plan, retained date, quarter/topic/class reuse and visible overlap warning',
  );
  console.log('PASS: all seven planning/volunteer/participant routes fit 360px and 768px layouts');
  for (const width of [320, 360, 390, 440, 650, 768, 1440]) {
    await cdp('Emulation.setDeviceMetricsOverride', {
      width,
      height: 956,
      deviceScaleFactor: 1,
      mobile: width <= 650,
    });
    for (const section of ['Program', 'Staffing', 'Preview Bulletin']) {
      await click(section, '.service-sections a');
      const header = await evaluate(`(() => {
        const bounds = (selector) => {
          const r = document.querySelector(selector).getBoundingClientRect();
          return { width: r.width, height: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
        };
        return {
          row: bounds('#workspace-main > header'), breadcrumb: bounds('#breadcrumb'), tools: bounds('#account-tools'),
          refresh: bounds('#account-tools > button'), account: bounds('.account-menu > summary'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      })()`);
      assert.equal(header.overflow, false, `${section} has no page overflow at ${width}px`);
      if (width <= 650) {
        assert.ok(
          header.breadcrumb.width >= header.row.width - 1,
          `Breadcrumb uses the full header width at ${width}px`,
        );
        assert.ok(
          header.tools.top >= header.breadcrumb.bottom,
          `Account controls have their own row at ${width}px`,
        );
        assert.ok(
          header.breadcrumb.height <= 42,
          `Service breadcrumb stays readable instead of wrapping word by word at ${width}px`,
        );
        assert.ok(
          header.refresh.height >= 44 && header.account.height >= 44,
          `Header controls remain easy to tap at ${width}px`,
        );
      } else {
        assert.ok(
          header.breadcrumb.right <= header.tools.left,
          `Desktop/tablet header does not overlap at ${width}px`,
        );
      }
      if (width === 440 && section === 'Program') await screenshot('mobile-header-440.png');
      if (width === 320 && section === 'Program') await screenshot('mobile-header-320.png');
    }
  }
  console.log(
    'PASS: service breadcrumbs and account controls at 320, 360, 390, 440, 650, 768, and 1440px',
  );
  await evaluate('window.__sabbathTest.role = "viewer"; window.__sabbathTest.signIn()');
  await click('Volunteer schedule', 'aside nav a');
  assert.equal(
    await evaluate(
      '[...document.querySelectorAll(".volunteer-schedule-row button")].every(b => b.textContent.trim() === "Open service")',
    ),
    true,
  );
  await evaluate('document.querySelector(".volunteer-schedule-panel .calendar-event").click()');
  await waitFor('!!document.querySelector(".program-workspace")');
  assert.equal(await evaluate('!!document.querySelector("dialog[open]")'), false);
  console.log(
    'PASS: approved viewers can read schedules and calendar links without coordinator edit controls',
  );
  await cdp('Page.navigate', { url: `${url}/?qa=weekly` });
  await waitFor('document.querySelectorAll(".sabbath-program").length === 2');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  assert.deepEqual(
    await evaluate(
      '[...document.querySelectorAll("nav[aria-label=Workspace] a")].map(a => a.textContent.trim().slice(1).trim())',
    ),
    ['Overview', 'Service planner', 'People', 'Volunteer schedule', 'My assignments'],
  );
  await screenshot('redesigned-overview-desktop.png');
  await click('Continue planning', '.heading .primary');
  assert.equal(await evaluate('new URLSearchParams(location.search).get("section")'), 'staffing');
  assert.equal(await evaluate('new URLSearchParams(location.search).get("service")'), 'worship');
  await evaluate(
    '(() => { const s = document.querySelector(".service-switcher select"); s.value = "this-sabbath"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await click('Program', '.service-sections a');
  await click('Service Comments', '.comments-panel summary');
  await writeDraft('PRIVATE UNSENT SCHOOL DRAFT');
  await click('Preview Bulletin', '.service-sections a');
  assert.ok(
    !/PRIVATE UNSENT/.test(await evaluate('document.querySelector(".bulletin-preview").innerText')),
  );
  await click('Program', '.service-sections a');
  assert.equal(
    await evaluate('document.querySelector("#service-comment-message").value'),
    'PRIVATE UNSENT SCHOOL DRAFT',
  );
  await evaluate(
    '(() => { const s = document.querySelector(".service-switcher select"); s.value = "worship"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  assert.equal(await evaluate('document.querySelector("#service-comment-message").value'), '');
  await evaluate(
    '(() => { const s = document.querySelector(".service-switcher select"); s.value = "this-sabbath"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  assert.equal(
    await evaluate('document.querySelector("#service-comment-message").value'),
    'PRIVATE UNSENT SCHOOL DRAFT',
  );
  await writeDraft('');
  await evaluate(
    '(() => { const s = document.querySelector(".service-switcher select"); s.value = "worship"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await click('Staffing', '.service-sections a');
  await screenshot('redesigned-service-desktop.png');
  await click('Program', '.service-sections a');
  await evaluate('history.back()');
  await waitFor(
    'document.querySelector(".service-sections [aria-current=page]")?.textContent.trim().startsWith("Staffing")',
  );
  await evaluate('history.forward()');
  await waitFor(
    'document.querySelector(".service-sections [aria-current=page]")?.textContent.trim() === "Program"',
  );
  await cdp('Page.reload');
  await waitFor(
    'document.querySelector(".program-workspace h1")?.textContent === "Divine Worship"',
  );
  assert.equal(
    await evaluate(
      'document.querySelector(".service-sections [aria-current=page]").textContent.trim()',
    ),
    'Program',
  );
  await click('Volunteer schedule', 'aside nav a');
  await evaluate(
    '(() => { const s = document.querySelector("#schedule-volunteer"); s.value = "teacher"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await evaluate(
    '(() => { const s = document.querySelector("#schedule-status"); s.value = "awaiting"; s.dispatchEvent(new Event("change", {bubbles:true})); })()',
  );
  await waitFor('new URLSearchParams(location.search).get("status") === "awaiting"');
  await cdp('Page.reload');
  await waitFor('document.querySelector("#schedule-volunteer")?.value === "teacher"');
  assert.equal(await evaluate('document.querySelector("#schedule-status").value'), 'awaiting');
  await click('People', 'aside nav a');
  await screenshot('redesigned-people-desktop.png');
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await overview();
  assert.equal(
    await evaluate('document.querySelector(".mobile-menu-button").getAttribute("aria-expanded")'),
    'false',
  );
  assert.ok(
    await evaluate(
      'document.querySelector(".account-menu summary").getBoundingClientRect().width >= 44',
    ),
  );
  await click('Account options', '.account-menu summary');
  assert.match(await evaluate('document.querySelector(".account-popover").innerText'), /Log out/);
  await click('Account options', '.account-menu summary');
  await screenshot('redesigned-overview-mobile.png');
  await click('Menu', '.mobile-menu-button');
  assert.ok(
    await evaluate(
      '[...document.querySelectorAll("nav[aria-label=Workspace] a")].every(a => a.getBoundingClientRect().height >= 44)',
    ),
  );
  await screenshot('redesigned-menu-mobile.png');
  await cdp('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Escape',
    code: 'Escape',
    windowsVirtualKeyCode: 27,
  });
  assert.equal(
    await evaluate('document.querySelector(".mobile-menu-button").getAttribute("aria-expanded")'),
    'false',
  );
  await cdp('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await click('Congregation settings');
  await fill('timezone', 'Mars/Olympus');
  await click('Save changes', 'dialog[open] button');
  await waitFor('!!document.querySelector("#planner-dialog-error")');
  assert.equal(
    await evaluate('document.querySelector("dialog[open]").getAttribute("aria-labelledby")'),
    'planner-dialog-title',
  );
  assert.equal(await evaluate('document.activeElement.id'), 'planner-dialog-error');
  await click('Close', 'dialog[open] button[aria-label=Close]');
  await click('Backups', '.backup-menu summary');
  await evaluate(
    '(() => { document.querySelector("input[type=file]").click = () => { window.__sabbathTest.pickerOpened = true; }; [...document.querySelectorAll(".backup-menu button")].find(b => b.textContent === "Import backup").focus(); })()',
  );
  await cdp('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
    text: '\r',
  });
  await cdp('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'Enter',
    code: 'Enter',
    windowsVirtualKeyCode: 13,
  });
  assert.equal(await evaluate('window.__sabbathTest.pickerOpened'), true);
  await evaluate('window.__sabbathTest.role = "viewer"; window.__sabbathTest.signIn()');
  await waitFor('!!document.querySelector(".sabbath-panel")');
  await evaluate(
    'history.pushState(null, "", "?qa=weekly&view=admin"); dispatchEvent(new PopStateEvent("popstate"))',
  );
  await waitFor('new URLSearchParams(location.search).get("view") === "overview"');
  assert.equal(await evaluate('!!document.querySelector("nav[aria-label=Administration]")'), false);
  await evaluate('window.__sabbathTest.role = "editor"; window.__sabbathTest.signIn()');
  await waitFor('!!document.querySelector(".sabbath-panel")');
  console.log(
    'PASS: grouped People navigation, service switcher, per-service comment drafts, Back/Forward/refresh and filter URLs, mobile menu, accessible import/dialog errors, and guarded admin links',
  );
  const weeklyText = await sabbathText();
  assert.match(weeklyText, /Sabbath School/);
  assert.match(weeklyText, /Divine Worship/);
  assert.ok(!weeklyText.includes('Friday Vespers'));
  // 18:00 in Los Angeles is 02:00 Saturday UTC; storage is local date + time.
  assert.equal(
    await evaluate(
      '[...document.querySelectorAll(".planner-calendar .calendar-event")].find(b => b.textContent.includes("Friday Vespers")).closest("td").querySelector("time").dateTime',
    ),
    '2026-12-04',
  );
  await click('My assignments', 'aside nav a');
  await click('Decline');
  await overview();
  const needed = await evaluate(
    '[...document.querySelectorAll("[data-service-id=this-sabbath] .sabbath-attention .secondary")].map(b => b.textContent)',
  );
  assert.equal(needed.length, 1);
  assert.match(needed[0], /Adult class.*Teacher needed/);
  assert.ok(!needed[0].includes('Junior'));
  await evaluate('document.querySelector(".sabbath-attention .secondary").click()');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=member_id]").value'),
    'teacher',
  );
  await fill('member_id', 'replacement');
  await save();
  await overview();
  await click('1 role awaiting reply', '.awaiting-replies summary');
  assert.match(await sabbathText(), /Adult class · Teacher awaiting reply/);
  await click('Adult class · Teacher scheduling conflict');
  assert.equal(
    await evaluate('document.querySelector("dialog[open] [name=member_id]").value'),
    'replacement',
  );
  await click('Close', 'dialog[open] button[aria-label=Close]');
  await screenshot('class-conflict-staffing.png');
  await overview();
  await evaluate('window.scrollTo(0, document.querySelector(".planner-calendar").offsetTop)');
  await evaluate(
    '[...document.querySelectorAll(".planner-calendar .calendar-event")].find(b => b.textContent.includes("Friday Vespers")).click()',
  );
  assert.equal(await evaluate('window.scrollY'), 0);
  assert.match(await evaluate('document.querySelector(".program-workspace").innerText'), /18:05/);
  assert.ok(!/Leader.s copy|Print leader/.test(await evaluate('document.body.innerText')));
  assert.equal(await evaluate('document.querySelector(".comments-panel").open'), false);
  await click('Service Comments (1)', '.comments-panel summary');
  assert.match(
    await evaluate('document.querySelector(".comments-panel").innerText'),
    /PRIVATE EXISTING COMMENT/,
  );
  await evaluate(
    'document.querySelector("#service-comment-message").value = "PRIVATE NEW COMMENT"',
  );
  await click('Post comment');
  await waitFor(
    'document.querySelector(".service-comments").innerText.includes("PRIVATE NEW COMMENT")',
  );
  await click('Preview Bulletin', '.service-sections a');
  assert.ok(
    !/PRIVATE|202 555/.test(
      await evaluate('document.querySelector(".bulletin-preview").innerText'),
    ),
  );
  await cdp('Emulation.setEmulatedMedia', { media: 'print' });
  assert.ok(
    await evaluate(
      '[...document.querySelectorAll(".print-bulletin li")].every(e => e.scrollWidth <= e.clientWidth && getComputedStyle(e).breakInside === "avoid")',
    ),
  );
  const longPdf = await cdp('Page.printToPDF', { preferCSSPageSize: true });
  const longBuffer = Buffer.from(longPdf.data, 'base64');
  assert.ok(
    (longBuffer.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length > 1,
    'Long bulletin paginates',
  );
  await writeFile(path.join(output, 'vespers-bulletin.pdf'), longBuffer);
  await cdp('Emulation.setEmulatedMedia', { media: 'screen' });
  await screenshot('mobile-bulletin-preview.png');
  console.log(
    'PASS: two Saturday services, Friday Vespers across UTC midnight, one-class decline, exact assignment/conflict shortcuts, retained comments, multi-page public PDF',
  );
  await cdp('Page.navigate', { url: `${url}/?qa=legacy-admin` });
  await waitFor('!!document.querySelector(".sabbath-panel")', 'Legacy admin workspace restored');
  assert.match(
    await evaluate('document.querySelector("nav[aria-label=Administration]").innerText'),
    /Admin workspace/,
  );
  assert.match(await evaluate('document.querySelector("#cloud-status").textContent'), /admin/);
  assert.match(await evaluate('document.body.innerText'), /Database update needed/);
  await click('Service planner', 'aside nav a');
  assert.match(await evaluate('document.querySelector("#content").innerText'), /Sabbath School/);
  assert.equal(await evaluate('window.__sabbathTest.version'), 7);
  assert.ok(await evaluate('window.__sabbathTest.rawReads > 0'));
  await screenshot('admin-missing-migration.png');
  await cdp('Page.navigate', { url: `${url}/?qa=legacy-viewer` });
  await waitFor(
    'document.querySelector("#content")?.innerText.includes("Church workspace unavailable")',
  );
  assert.match(
    await evaluate('document.querySelector("#content").innerText'),
    /20261202_participants_contact_privacy.sql/,
  );
  assert.equal(await evaluate('window.__sabbathTest.rawReads'), 0);
  await cdp('Page.navigate', { url: `${url}/?qa=hang` });
  await waitFor('document.querySelector("#content")?.innerText.includes("Checking church access")');
  await waitFor(
    'document.querySelector("#content")?.innerText.includes("timed out")',
    'Access timeout is visible',
    400,
  );
  assert.match(
    await evaluate('document.querySelector("#cloud-status").textContent'),
    /Workspace unavailable/,
  );
  assert.equal(await evaluate('window.__sabbathTest.version'), 7);
  await evaluate('window.__sabbathTest.hangAccess = false');
  await click('Retry church access');
  await waitFor('!!document.querySelector(".sabbath-panel")', 'Workspace recovers after retry');
  assert.equal(await evaluate('window.__sabbathTest.version'), 7);
  console.log(
    'PASS: missing migration restores admin plans, blocks raw viewer reads, and explains the required upgrade',
  );
  console.log(
    'PASS: hung access checks time out and retry restores the workspace without changing saved data',
  );
  assert.deepEqual(failures, [], 'No browser runtime errors');
  console.log(
    'PASS: mobile confirmation and Overview at 390px without page overflow or runtime errors',
  );
  console.log(`Artifacts: ${output}`);
  await send('Browser.close');
} finally {
  ws?.close();
  if (browser && browser.exitCode === null) browser.kill();
  await server.close();
  // Only remove the absolute, unique temporary Chrome profile created above.
  const resolved = path.resolve(profile);
  if (
    path.dirname(resolved) === path.resolve(tmpdir()) &&
    path.basename(resolved).startsWith('gather-browser-')
  ) {
    await rm(resolved, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
