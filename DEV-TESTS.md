DEV-TESTS — Test guidance for client-side editor

Group editor readiness
- The group editor module emits a readiness flag and events to help tests coordinate with client initialization:
  - `window.__KIEN_GROUP_EDITOR_READY === true` — boolean set when the module has finished loading and drained any queued calls.
  - `venuegrid:groupEditorReady` (alias: `kienen:groupEditorReady`) — CustomEvent dispatched when the module is ready.
  - `venuegrid:groupListPopulated` (alias: `kienen:groupListPopulated`) — CustomEvent dispatched after `renderGroupList()` populates the group list panel.

Recommended Puppeteer patterns
- Wait for module readiness (robust against load-order differences):

  await page.waitForFunction(() => window.__KIEN_GROUP_EDITOR_READY === true, { timeout: 10000 });

- Or listen for the ready event inside the page if you prefer an event-based wait:

  await page.evaluate(() => new Promise(res => {
    if (window.__KIEN_GROUP_EDITOR_READY) return res();
    window.addEventListener('venuegrid:groupEditorReady', () => res());
  }));

Prefer calling module APIs for deterministic actions
- Tests that need to trigger editor actions (delete, select) should prefer calling the exposed module API instead of clicking rendered DOM controls. Example:

  await page.evaluate(() => {
    // ensure caches are populated first (loadAdminLayout or fetch)
    if (window.groupEditor && typeof window.groupEditor.selectGroup === 'function') {
      window.groupEditor.selectGroup('GroupName');
    }
    if (window.groupEditor && typeof window.groupEditor.removeGroupFromSelection === 'function') {
      window.groupEditor.removeGroupFromSelection();
    }
  });

Notes
- Avoid permanently overriding app helpers in tests; prefer using the module readiness event and/or populating client caches from server payloads before calling module API.
- Keep E2E tests focused on behavior rather than fragile DOM structure — module API calls are faster and less brittle when the app is modularized.
