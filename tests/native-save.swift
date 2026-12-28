// Compile with mac-app/main.swift and -D NATIVE_SAVE_TEST. No app registration,
// real user files, save panels, or persistent website data are needed.
import AppKit
import WebKit

private final class SaveTest: NSObject, NSApplicationDelegate, WKURLSchemeHandler {
    let shell = Controller(defaults: nil)
    let html = try! Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
    let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".sloth")
    var timer: Timer?
    var step = 0
    func finish(_ error: String? = nil) -> Never {
        try? FileManager.default.removeItem(at: file)
        print(error.map { "FAIL: " + $0 } ?? "PASS: language switching, Cmd-comma, native open, Cmd-Shift-S, repeat Cmd-S, readback, external change protection")
        exit(error == nil ? 0 : 1)
    }
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        task.didReceive(URLResponse(url: task.request.url!, mimeType: "text/html",
                                    expectedContentLength: html.count, textEncodingName: "utf-8"))
        task.didReceive(html)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
    func applicationDidFinishLaunching(_ note: Notification) {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.setURLSchemeHandler(self, forURLScheme: appScheme)
        cfg.userContentController.addUserScript(WKUserScript(
            source: "localStorage.setItem('lazyfig.language', 'zh-Hant');",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController.add(shell, name: "figurelab")
        cfg.userContentController.addScriptMessageHandler(shell, contentWorld: .page, name: "figurelabFiles")
        shell.web = EditorView(frame: NSRect(x: 0, y: 0, width: 1150, height: 700), configuration: cfg)
        shell.web.navigationDelegate = shell
        shell.window = NSWindow(contentRect: shell.web.frame, styleMask: [.titled], backing: .buffered, defer: false)
        shell.window.contentView = shell.web
        shell.buildMenu()
        checkMenu(english: true)
        shell.window.orderBack(nil)
        shell.web.load(URLRequest(url: URL(string: "app://local/index.html")!))
        timer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in self.advance() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 30) { self.finish("timeout at step \(self.step)") }
    }
    private func checkMenu(english: Bool) {
        let items = NSApp.mainMenu?.items.flatMap { $0.submenu?.items ?? [] } ?? []
        let settings = items.first { $0.action == #selector(Controller.cmdSettings) }
        let saveAs = items.first { $0.action == #selector(Controller.cmdSaveAs) }
        guard settings?.title == (english ? "Settings…" : "設定…"),
              settings?.keyEquivalent == ",", settings?.keyEquivalentModifierMask == .command,
              saveAs?.title == (english ? "Save As…" : "另存新檔…")
        else { finish("Expected \(english ? "English" : "Traditional Chinese") native menu") }
    }
    private func pressCommand(_ keyCode: CGKeyCode, shift: Bool = false) {
        // Let AppKit derive the characters for the key and active input source.
        // Dispatch only to this test application's menu, never to the system.
        guard let key = CGEvent(keyboardEventSource: nil, virtualKey: keyCode, keyDown: true)
        else { finish("Could not create key event") }
        key.flags = shift ? [.maskCommand, .maskShift] : .maskCommand
        guard let event = NSEvent(cgEvent: key),
              NSApp.mainMenu?.performKeyEquivalent(with: event) == true
        else { finish("Missing Command shortcut for key \(keyCode), shift \(shift)") }
    }
    private func advance() {
        guard step >= 0 else { return }
        let current = step
        step = -1
        let script = [
            "if(!window.flOpenProject || !autosaveReady) return false; return (await readFileAsDataURL(await createProjectFile())).split(',')[1]",
            """
            if(!projectTarget?.token) return false;
            window.alert = msg => window.failure = msg;
            const dispatch = window.flCommand;
            window.commands = [];
            window.flCommand = cmd => {
                window.commands.push(cmd);
                if (cmd !== 'saveAs') return dispatch(cmd);
            };
            renameActiveTab('第一版');
            window.beforeSwitch = [snapshot(), projectTarget.token];
            return true;
            """,
            """
            const dialog = document.getElementById('languageDlg');
            if (!dialog?.open) return false;
            dialog.querySelector('[data-language="en"]').click();
            return true;
            """,
            """
            if (document.getElementById('languageDlg').open || localStorage.getItem('lazyfig.language') !== 'en') return false;
            if (snapshot() !== window.beforeSwitch[0] || projectTarget?.token !== window.beforeSwitch[1])
                throw new Error('Changing the menu language reset an edit or its destination');
            return true;
            """,
            """
            if (savingProject || hasChanges()) return false;
            renameActiveTab('第二版');
            return true;
            """,
            """
            const dialog = document.getElementById('languageDlg');
            if (!dialog?.open) return false;
            dialog.querySelector('[data-language="zh-Hant"]').click();
            nativeBridge.postMessage({cmd:'language', language:'invalid'});
            return true;
            """,
            "return !document.getElementById('languageDlg').open && localStorage.getItem('lazyfig.language') === 'zh-Hant'",
            "return !savingProject && !hasChanges()"
        ][current]
        shell.web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            do {
                let value = try result.get()
                if value as? Bool == false { self.step = current; return }
                switch current {
                case 0:
                    self.checkMenu(english: false)
                    guard let b64 = value as? String, let data = Data(base64Encoded: b64) else { self.finish("fixture") }
                    try data.write(to: self.file, options: .withoutOverwriting)
                    self.shell.application(NSApp, openFiles: [self.file.path])
                case 1, 4: self.pressCommand(43) // Cmd+,
                case 2, 5: break // Let WebKit deliver language messages before the next check.
                case 3:
                    self.checkMenu(english: true)
                    self.pressCommand(1, shift: true) // Cmd+Shift+S
                    self.pressCommand(1) // Cmd+S
                case 6:
                    self.checkMenu(english: false)
                    self.pressCommand(1)
                default: try self.readBack(); return
                }
                self.step = current + 1
            } catch { self.finish("\(error)") }
        }
    }
    private func readBack() throws {
        let data = try Data(contentsOf: file)
        let changed = Data("externally modified".utf8)
        try changed.write(to: file, options: .atomic)
        let script = """
        if (window.commands.join(',') !== 'settings,saveAs,save,settings,save') throw new Error('Menu commands: ' + window.commands);
        const raw = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
        const saved = await readProjectFile(new Blob([raw]));
        if (saved.tabs.length !== 1 || saved.tabs[0].name !== '第二版') return false;
        renameActiveTab('第三版');
        return !(await saveProject()) && hasChanges() && window.failure.includes('變更');
        """
        shell.web.callAsyncJavaScript(script, arguments: ["encoded":data.base64EncodedString()], in: nil, in: .page) { result in
            do {
                guard try result.get() as? Bool == true, try Data(contentsOf: self.file) == changed
                    else { self.finish("readback or external update") }
                self.finish()
            } catch { self.finish("\(error)") }
        }
    }
}
func runNativeSaveTest() {
    let app = NSApplication.shared
    let test = SaveTest()
    app.delegate = test
    app.setActivationPolicy(.accessory)
    withExtendedLifetime(test) { app.run() }
}
