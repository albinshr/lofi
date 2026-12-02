const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

let panel;

function activate(context) {
  const openCanvas = () => {
    if (panel) {
      panel.reveal();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      'lofi.canvas',
      'LoFi',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: []
      }
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'lofi-icon.png');
    panel.onDidDispose(() => {
      panel = undefined;
    });
    const htmlPath = path.join(context.extensionPath, 'lofi.html');
    panel.webview.html = fs.readFileSync(htmlPath, 'utf8');
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('lofi.openCanvas', openCanvas),
    vscode.commands.registerCommand('wireframe.openCanvas', openCanvas)
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
