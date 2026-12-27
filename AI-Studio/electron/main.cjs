'use strict';
const {app, Menu} = require('electron');
const {createDesktop} = require('./desktop.cjs');

app.setName('AI BOX');
app.setAppUserModelId('app.aibox.desktop');
app.enableSandbox();
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let controller;
  app.on('second-instance', () => {
    if (!controller || controller.isDestroyed()) return;
    if (controller.isMinimized()) controller.restore();
    controller.show();
    controller.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    controller = createDesktop().host;
  });
}
