// web-push@4 is ESM-only: it dropped the default export and ESM namespace objects
// are frozen, so neither `import webpush from 'web-push'` nor the test mocks
// (`webpush.sendNotification = ...`, `spyOn(webpush, 'sendNotification')`) can work
// against it directly. This shim restores the v3 shape — one plain mutable object
// with just the functions the app uses — so call sites and tests stay unchanged.
import * as core from 'web-push';

const webpush = {
  generateVAPIDKeys: core.generateVAPIDKeys,
  setVapidDetails: core.setVapidDetails,
  sendNotification: core.sendNotification,
};

export default webpush;
