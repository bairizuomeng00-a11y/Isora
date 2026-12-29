import { tr } from '../shared/i18n';
import { BrowserWindow, ipcMain } from 'electron';
let window: BrowserWindow;
export function bindWindow(win: BrowserWindow) {
  window = win;
}
export function shellWindow() {
  return window;
}
export function trustedHandle(name: string, fn: Function) {
  ipcMain.handle(name, (event, ...args) => {
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      !event.senderFrame.url.startsWith('file:')
    )
      throw Error(tr('只允许本地管理界面操作'));
    return fn(event, ...args);
  });
}
export function send(type: string, value?: unknown) {
  if (window && !window.isDestroyed() && !window.webContents.isDestroyed())
    window.webContents.send('spaces:event', type, value);
}
