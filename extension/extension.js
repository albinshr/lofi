const vscode = require('vscode');
const fs = require('fs');
const path = require('path');

let panel;

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('wireframe.openCanvas', () => {
      if (panel) {
        panel.reveal();
        return;
      }
      panel = vscode.window.createWebviewPanel(
        'wireframe.canvas',
        'Wireframe',
        vscode.ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: []
        }
      );
      panel.onDidDispose(() => {
        panel = undefined;
      });
      const htmlPath = path.join(context.extensionPath, 'wireframe-standalone.html');
      panel.webview.html = fs.readFileSync(htmlPath, 'utf8');
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
