// SPDX-License-Identifier: AGPL-3.0-only
// LazyFig — native macOS shell around the single-file editor.
//
// The page is served over a custom app:// scheme rather than file://, because
// WebKit gives file:// pages an opaque origin where localStorage (the editor's
// autosave) is unavailable.

import AppKit
import WebKit
import UniformTypeIdentifiers

let appScheme = "app"
let appHost = "local"
let slothType = UTType(exportedAs: "tw.johnnylin.figurelab.sloth", conformingTo: .png)

private enum AppLanguage: String {
    case english = "en"
    case traditionalChinese = "zh-Hant"

    static let preference = "lazyfig.language"

    func callAsFunction(_ english: String, _ traditionalChinese: String) -> String {
        self == .traditionalChinese ? traditionalChinese : english
    }
}

private enum ProjectFileError: Error {
    case changedOnDisk
    case invalidFile
}

// Keep access to the user-chosen URL in AppKit. The page receives a session
// token only. A stale token or a changed file must not replace another project.
struct ProjectDestination {
    let url: URL
    let token: String
    private let modified: Date?
    private let size: Int?

    init(_ url: URL, token: String = UUID().uuidString) throws {
        let values = try url.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey])
        self.url = url
        self.token = token
        modified = values.contentModificationDate
        size = values.fileSize
    }

    func replace(with data: Data) throws -> ProjectDestination {
        let current = try ProjectDestination(URL(fileURLWithPath: url.path))
        guard modified != nil, current.modified == modified, current.size == size else {
            throw ProjectFileError.changedOnDisk
        }
        try data.write(to: url, options: .atomic)
        return try ProjectDestination(URL(fileURLWithPath: url.path), token: token)
    }
}

final class EditorView: WKWebView {
    var openDropped: (([URL]) -> Void)?

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        // WKWebView drops deliver a File without write access. Keep original
        // URLs for project drops and leave image drops and layer sorting alone.
        if let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self],
                options: [.urlReadingFileURLsOnly: true]) as? [URL], !urls.isEmpty,
           urls.allSatisfy({ $0.pathExtension.lowercased() == "sloth" }) {
            openDropped?(urls)
            return true
        }
        return super.performDragOperation(sender)
    }
}

private final class PageSchemeHandler: NSObject, WKURLSchemeHandler {
    var language: AppLanguage = .english

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        let name = url.path == "" || url.path == "/" ? "/index.html" : url.path
        let file = Bundle.main.resourceURL!.appendingPathComponent(String(name.dropFirst()))
        guard let data = try? Data(contentsOf: file) else {
            task.didFailWithError(NSError(domain: "FigureLab", code: 404,
                userInfo: [NSLocalizedDescriptionKey: language("Could not find \(name).", "找不到 \(name)")]))
            return
        }
        let mime = file.pathExtension == "html" ? "text/html" : "application/octet-stream"
        let resp = URLResponse(url: url, mimeType: mime,
                               expectedContentLength: data.count, textEncodingName: "utf-8")
        task.didReceive(resp)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Controller: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate,
                        WKScriptMessageHandler, WKScriptMessageHandlerWithReply, NSWindowDelegate {
    var window: NSWindow!
    var web: WKWebView!
    private var pinchMonitor: Any?
    private var pageReady = false
    private var pendingProjects: [URL] = []
    private var openingProject = false
    private var project: ProjectDestination?
    private var writingProject = false
    private var checkingClose = false
    private let defaults: UserDefaults?
    private let pageHandler = PageSchemeHandler()
    private var language: AppLanguage { pageHandler.language }

    // The editor owns language selection. Mirror it for the native menus and
    // loading errors that can appear before WebKit sends its first message.
    init(defaults: UserDefaults? = .standard) {
        self.defaults = defaults
        super.init()
    }

    private func setLanguage(_ code: String) {
        guard let next = AppLanguage(rawValue: code) else { return }
        defaults?.set(next.rawValue, forKey: AppLanguage.preference)
        guard next != language else { return }
        pageHandler.language = next
        buildMenu()
    }

    // MARK: launch

    func applicationDidFinishLaunching(_ note: Notification) {
        let cfg = WKWebViewConfiguration()
        if let code = defaults?.string(forKey: AppLanguage.preference),
           let saved = AppLanguage(rawValue: code) {
            pageHandler.language = saved
            cfg.userContentController.addUserScript(WKUserScript(
                source: "window.lazyFigPreferredLanguage = '\(saved.rawValue)';",
                injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        cfg.setURLSchemeHandler(pageHandler, forURLScheme: appScheme)
        cfg.userContentController.add(self, name: "figurelab")
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "figurelabFiles")
        cfg.websiteDataStore = .default()
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")

        let editor = EditorView(frame: .zero, configuration: cfg)
        editor.openDropped = { [weak self] urls in
            self?.pendingProjects.append(contentsOf: urls)
            self?.openNextProject()
        }
        web = editor
        web.uiDelegate = self
        web.navigationDelegate = self
        web.allowsMagnification = false

        let size = NSSize(width: 1440, height: 900)
        window = NSWindow(contentRect: NSRect(origin: .zero, size: size),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "LazyFig"
        // A slim titlebar tinted like the app's own chrome: it stays draggable and
        // keeps the traffic lights clear of the page, without a second title.
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.backgroundColor = NSColor(srgbRed: 0.122, green: 0.129, blue: 0.149, alpha: 1)
        window.appearance = NSAppearance(named: .darkAqua)
        window.minSize = NSSize(width: 900, height: 600)
        window.contentView = web
        window.delegate = self
        window.setFrameAutosaveName("FigureLabWindow")
        window.center()
        window.makeKeyAndOrderFront(nil)

        buildMenu()
        installPinchZoom()
        web.load(URLRequest(url: URL(string: "\(appScheme)://\(appHost)/index.html")!))
        NSApp.activate(ignoringOtherApps: true)
    }

    /// Trackpad pinch. Caught before the event reaches WebKit so the canvas
    /// zooms instead of the whole page, and so it can never fire twice.
    private func installPinchZoom() {
        pinchMonitor = NSEvent.addLocalMonitorForEvents(matching: .magnify) { [weak self] event in
            guard let self, event.window === self.window else { return event }
            let p = self.web.convert(event.locationInWindow, from: nil)
            let x = p.x
            let y = self.web.bounds.height - p.y          // AppKit origin is bottom-left
            let factor = 1 + event.magnification
            self.js(String(format: "window.flZoom && flZoom(%.5f, %.1f, %.1f)", factor, x, y))
            return nil
        }
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if !pageReady { return .terminateNow }
        guard !checkingClose, window.attachedSheet == nil, !writingProject else { return .terminateCancel }
        checkingClose = true
        let finish: (Bool) -> Void = { allow in
            self.checkingClose = false
            sender.reply(toApplicationShouldTerminate: allow)
        }
        web.evaluateJavaScript("projectCloseState()") { state, _ in
            if state as? String == "clean" { finish(true); return }
            if state as? String == "saving" { finish(false); return }
            let panel = NSAlert()
            panel.messageText = self.language("Save your project before quitting?", "離開前要儲存專案嗎？")
            panel.informativeText = self.language(
                "Unsaved changes will be lost. Apply any background removal, warp, or crop preview before saving to keep those edits.",
                "未儲存的變更會遺失。去背、變形與裁切預覽需先套用才會存入專案。")
            panel.addButton(withTitle: self.language("Save", "儲存"))
            panel.addButton(withTitle: self.language("Cancel", "取消")).keyEquivalent = "\u{1b}"
            panel.addButton(withTitle: self.language("Don’t Save", "不儲存"))
            panel.beginSheetModal(for: self.window) { response in
                if response != .alertFirstButtonReturn { finish(response == .alertThirdButtonReturn); return }
                self.web.callAsyncJavaScript("return await saveProject() && !hasChanges()",
                    arguments: [:], in: nil, in: .page) { result in
                    if case .success(let ok) = result { finish(ok as? Bool == true) }
                    else { finish(false) }
                }
            }
        }
        return .terminateLater
    }

    // Finder may deliver files before the WebKit editor has finished loading.
    // Queue explicit opens; an ordinary launch still starts with a blank canvas.
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        pendingProjects.append(contentsOf: filenames.map { URL(fileURLWithPath: $0) })
        openNextProject()
        sender.reply(toOpenOrPrint: .success)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
        pageReady = false
        project = nil
    }

    private func openNextProject() {
        guard pageReady, !openingProject, !writingProject, !pendingProjects.isEmpty else { return }
        openingProject = true
        let url = pendingProjects.removeFirst()
        window.makeKeyAndOrderFront(nil)
        DispatchQueue.global(qos: .userInitiated).async {
            do {
                let values = try url.resourceValues(forKeys: [.fileSizeKey, .isRegularFileKey])
                guard values.isRegularFile == true, let size = values.fileSize, size <= 512 * 1024 * 1024 else {
                    throw ProjectFileError.invalidFile
                }
                let file = url.pathExtension.lowercased() == "sloth" ? try ProjectDestination(url) : nil
                let data = try Data(contentsOf: url).base64EncodedString()
                DispatchQueue.main.async {
                    self.web.callAsyncJavaScript("return await window.flOpenProject(data, name, token)",
                        arguments: ["data": data, "name": url.lastPathComponent, "token": file?.token ?? ""],
                        in: nil, in: .page) { result in
                        if case .failure(let error) = result { self.showOpenError(error) }
                        else { self.project = file }
                        self.openingProject = false
                        self.openNextProject()
                    }
                }
            } catch {
                DispatchQueue.main.async {
                    self.showOpenError(error)
                    self.openingProject = false
                    self.openNextProject()
                }
            }
        }
    }

    private func showOpenError(_ error: Error) {
        let message = error as? ProjectFileError == .invalidFile
            ? language("Choose a LazyFig project of 512 MB or less.", "請選擇不超過 512 MB 的 LazyFig 專案檔。")
            : error.localizedDescription
        alert(language("Couldn’t open project", "無法開啟專案"), message)
    }

    // MARK: menu

    /// Menu item routed to this controller (drives the web app).
    private func item(_ title: String, _ sel: Selector, _ key: String,
                      _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let it = NSMenuItem(title: title, action: sel, keyEquivalent: key)
        it.keyEquivalentModifierMask = mods
        it.target = self
        return it
    }

    /// Menu item left to the responder chain — required for the standard
    /// window and application commands to reach AppKit at all.
    private func std(_ title: String, _ sel: Selector, _ key: String,
                     _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
        let it = NSMenuItem(title: title, action: sel, keyEquivalent: key)
        it.keyEquivalentModifierMask = mods
        return it
    }

    /// Tool switches keep bare letters out of the menu: a modifier-less key
    /// equivalent would fire while the user is typing in the text tool.
    private func toolItem(_ title: String, _ letter: String, _ sel: Selector) -> NSMenuItem {
        let it = NSMenuItem(title: "\(title)　\(letter.uppercased())", action: sel, keyEquivalent: "")
        it.target = self
        return it
    }

    func buildMenu() {
        let main = NSMenu()

        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(item(language("About LazyFig", "關於 LazyFig"), #selector(about), ""))
        appMenu.addItem(.separator())
        appMenu.addItem(item(language("Settings…", "設定…"), #selector(cmdSettings), ","))
        appMenu.addItem(.separator())
        appMenu.addItem(std(language("Hide LazyFig", "隱藏 LazyFig"), #selector(NSApplication.hide(_:)), "h"))
        appMenu.addItem(std(language("Hide Others", "隱藏其他"), #selector(NSApplication.hideOtherApplications(_:)),
                            "h", [.command, .option]))
        appMenu.addItem(std(language("Show All", "顯示全部"), #selector(NSApplication.unhideAllApplications(_:)), ""))
        appMenu.addItem(.separator())
        appMenu.addItem(std(language("Quit LazyFig", "結束 LazyFig"), #selector(NSApplication.terminate(_:)), "q"))
        appItem.submenu = appMenu
        main.addItem(appItem)

        let fileItem = NSMenuItem()
        let fileMenu = NSMenu(title: language("File", "檔案"))
        fileMenu.addItem(item(language("New Document…", "新檔案／新分頁…"), #selector(cmdNew), "n"))
        fileMenu.addItem(item(language("New Tab…", "新分頁…"), #selector(cmdNew), "t"))
        fileMenu.addItem(item(language("Import Image, PSD, or AI…", "匯入圖片／PSD／AI…"), #selector(cmdImport), "i"))
        fileMenu.addItem(.separator())
        fileMenu.addItem(item(language("Open Project…", "開啟專案…"), #selector(cmdOpen), "o"))
        fileMenu.addItem(item(language("Save Project", "儲存專案"), #selector(cmdSave), "s"))
        fileMenu.addItem(item(language("Save As…", "另存新檔…"), #selector(cmdSaveAs), "s", [.command, .shift]))
        fileMenu.addItem(.separator())
        fileMenu.addItem(item(language("Export PNG…", "匯出 PNG…"), #selector(cmdPNG), "e"))
        fileMenu.addItem(item(language("Export JPEG…", "匯出 JPEG…"), #selector(cmdJPG), "e", [.command, .option]))
        fileMenu.addItem(item(language("Export TIFF…", "匯出 TIFF…"), #selector(cmdTIF), "e", [.command, .control]))
        fileMenu.addItem(item(language("Export SVG…", "匯出 SVG…"), #selector(cmdSVG), "e", [.command, .shift]))
        fileMenu.addItem(item(language("Export PDF…", "匯出 PDF…"), #selector(cmdPDF), "p", [.command, .shift]))
        fileMenu.addItem(.separator())
        fileMenu.addItem(item(language("Close Tab", "關閉分頁"), #selector(cmdCloseTab), "w"))
        fileMenu.addItem(std(language("Close Window", "關閉視窗"), #selector(NSWindow.performClose(_:)), "w", [.command, .shift]))
        fileItem.submenu = fileMenu
        main.addItem(fileItem)

        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: language("Edit", "編輯"))
        editMenu.addItem(item(language("Undo", "復原"), #selector(cmdUndo), "z"))
        editMenu.addItem(item(language("Redo", "重做"), #selector(cmdRedo), "z", [.command, .shift]))
        editMenu.addItem(.separator())
        editMenu.addItem(item(language("Cut", "剪下"), #selector(cmdCut), "x"))
        editMenu.addItem(item(language("Copy", "複製"), #selector(cmdCopy), "c"))
        editMenu.addItem(item(language("Paste", "貼上"), #selector(cmdPaste), "v"))
        editMenu.addItem(item(language("Duplicate", "再製"), #selector(cmdDuplicate), "d"))
        editMenu.addItem(item(language("Delete　⌫", "刪除　⌫"), #selector(cmdDelete), ""))
        editMenu.addItem(.separator())
        editMenu.addItem(item(language("Select All", "全選"), #selector(cmdSelectAll), "a"))
        editMenu.addItem(item(language("Deselect or End Editing　Esc", "取消選取／結束編輯　esc"), #selector(cmdCancel), ""))
        editMenu.addItem(.separator())
        editMenu.addItem(item(language("Edit Nodes", "編輯節點"), #selector(cmdNodes), "n", [.command, .shift]))
        editMenu.addItem(item(language("Mesh Warp", "網格變形"), #selector(cmdWarp), "d", [.command, .shift]))
        editMenu.addItem(item(language("Crop", "裁切"), #selector(cmdCropCanvas), "c", [.command, .option]))
        editMenu.addItem(item(language("Trim Whitespace", "裁掉留白"), #selector(cmdTrim), "c", [.command, .option, .shift]))
        editItem.submenu = editMenu
        main.addItem(editItem)

        let arrItem = NSMenuItem()
        let arrMenu = NSMenu(title: language("Arrange", "排列"))
        arrMenu.addItem(item(language("Group", "群組"), #selector(cmdGroup), "g"))
        arrMenu.addItem(item(language("Ungroup", "解除群組"), #selector(cmdUngroup), "g", [.command, .shift]))
        arrMenu.addItem(.separator())
        arrMenu.addItem(item(language("Bring to Front", "移至最前"), #selector(cmdFront), "]", [.command, .shift]))
        arrMenu.addItem(item(language("Bring Forward", "上移一層"), #selector(cmdUp), "]"))
        arrMenu.addItem(item(language("Send Backward", "下移一層"), #selector(cmdDown), "["))
        arrMenu.addItem(item(language("Send to Back", "移至最後"), #selector(cmdBack), "[", [.command, .shift]))
        arrMenu.addItem(.separator())
        let ctlCmd: NSEvent.ModifierFlags = [.command, .control]
        arrMenu.addItem(item(language("Align Left", "靠左對齊"), #selector(cmdAlignL), "l", ctlCmd))
        arrMenu.addItem(item(language("Center Horizontally", "水平置中"), #selector(cmdAlignCX), "h", ctlCmd))
        arrMenu.addItem(item(language("Align Right", "靠右對齊"), #selector(cmdAlignR), "r", ctlCmd))
        arrMenu.addItem(item(language("Align Top", "靠上對齊"), #selector(cmdAlignT), "t", ctlCmd))
        arrMenu.addItem(item(language("Center Vertically", "垂直置中"), #selector(cmdAlignCY), "m", ctlCmd))
        arrMenu.addItem(item(language("Align Bottom", "靠下對齊"), #selector(cmdAlignB), "b", ctlCmd))
        arrItem.submenu = arrMenu
        main.addItem(arrItem)

        let toolItemRoot = NSMenuItem()
        let toolMenu = NSMenu(title: language("Tools", "工具"))
        toolMenu.addItem(toolItem(language("Select", "選取"), "v", #selector(toolSelect)))
        toolMenu.addItem(toolItem(language("Line", "直線"), "l", #selector(toolLine)))
        toolMenu.addItem(toolItem(language("Arrow", "箭頭"), "a", #selector(toolArrow)))
        toolMenu.addItem(toolItem(language("Rectangle", "矩形"), "r", #selector(toolRect)))
        toolMenu.addItem(toolItem(language("Ellipse", "橢圓"), "o", #selector(toolEllipse)))
        toolMenu.addItem(toolItem(language("Curve", "曲線"), "p", #selector(toolCurve)))
        toolMenu.addItem(toolItem(language("Freehand", "手繪"), "b", #selector(toolPencil)))
        toolMenu.addItem(toolItem(language("Text", "文字"), "t", #selector(toolText)))
        toolItemRoot.submenu = toolMenu
        main.addItem(toolItemRoot)

        let viewItem = NSMenuItem()
        let viewMenu = NSMenu(title: language("View", "檢視"))
        viewMenu.addItem(item(language("Zoom In", "放大"), #selector(cmdZoomIn), "+"))
        // ⌘= types "=", ⌘⇧= types "+"; accept both without showing two rows.
        let zoomAlt = item(language("Zoom In", "放大"), #selector(cmdZoomIn), "=")
        zoomAlt.isHidden = true
        viewMenu.addItem(zoomAlt)
        viewMenu.addItem(item(language("Zoom Out", "縮小"), #selector(cmdZoomOut), "-"))
        viewMenu.addItem(item(language("Actual Size", "實際大小"), #selector(cmdZoom100), "1"))
        viewMenu.addItem(item(language("Fit to Window", "適合視窗"), #selector(cmdFit), "0"))
        viewItem.submenu = viewMenu
        main.addItem(viewItem)

        let winItem = NSMenuItem()
        let winMenu = NSMenu(title: language("Window", "視窗"))
        winMenu.addItem(item(language("Next Tab", "下一個分頁"), #selector(cmdNextTab), "\t", [.control]))
        winMenu.addItem(item(language("Previous Tab", "上一個分頁"), #selector(cmdPrevTab), "\t", [.control, .shift]))
        winMenu.addItem(.separator())
        winMenu.addItem(std(language("Minimize", "最小化"), #selector(NSWindow.performMiniaturize(_:)), "m"))
        winMenu.addItem(std(language("Zoom", "縮放"), #selector(NSWindow.performZoom(_:)), ""))
        // macOS supplies its own full-screen item (Fn+F) once one is present here.
        winMenu.addItem(std(language("Enter Full Screen", "進入全螢幕"), #selector(NSWindow.toggleFullScreen(_:)),
                            "f", [.command, .control]))
        winMenu.addItem(.separator())
        winMenu.addItem(std(language("Bring All to Front", "全部移至最前"), #selector(NSApplication.arrangeInFront(_:)), ""))
        winItem.submenu = winMenu
        main.addItem(winItem)

        let helpItem = NSMenuItem()
        let helpMenu = NSMenu(title: language("Help", "說明"))
        helpMenu.addItem(item(language("Keyboard Shortcuts and Help", "快速鍵與操作說明"), #selector(cmdHelp), "/", [.command, .shift]))
        helpItem.submenu = helpMenu
        main.addItem(helpItem)

        NSApp.mainMenu = main
        NSApp.windowsMenu = winMenu
        NSApp.helpMenu = helpMenu
    }


    private func js(_ code: String) { web.evaluateJavaScript(code, completionHandler: nil) }
    private func send(_ cmd: String) { js("window.flCommand && flCommand('\(cmd)')") }

    @objc func cmdSettings() { send("settings") }
    @objc func cmdNew() { send("new") }
    @objc func cmdImport() { send("import") }
    @objc func cmdOpen() { send("open") }
    @objc func cmdSave() { send("save") }
    @objc func cmdSaveAs() { send("saveAs") }
    @objc func cmdPNG() { send("png") }
    @objc func cmdSVG() { send("svg") }
    @objc func cmdUndo() { send("undo") }
    @objc func cmdRedo() { send("redo") }
    @objc func cmdDuplicate() { send("duplicate") }
    @objc func cmdDelete() { send("delete") }
    @objc func cmdSelectAll() { send("selectAll") }
    @objc func cmdFit() { send("fit") }
    @objc func cmdZoom100() { send("zoom100") }
    @objc func cmdZoomIn() { send("zoomIn") }
    @objc func cmdZoomOut() { send("zoomOut") }
    @objc func cmdHelp() { send("help") }
    @objc func cmdJPG() { send("jpeg") }
    @objc func cmdTIF() { send("tiff") }
    @objc func cmdPDF() { send("pdf") }
    @objc func cmdCloseTab() { send("closeTab") }
    @objc func cmdNextTab() { send("nextTab") }
    @objc func cmdPrevTab() { send("prevTab") }
    @objc func cmdCancel() { send("cancel") }
    @objc func cmdNodes() { send("nodes") }
    @objc func cmdWarp() { send("warp") }
    @objc func cmdCropCanvas() { send("cropCanvas") }
    @objc func cmdTrim() { send("trim") }
    @objc func cmdGroup() { send("group") }
    @objc func cmdUngroup() { send("ungroup") }
    @objc func cmdFront() { send("front") }
    @objc func cmdUp() { send("up") }
    @objc func cmdDown() { send("down") }
    @objc func cmdBack() { send("back") }
    @objc func cmdAlignL() { send("align-l") }
    @objc func cmdAlignCX() { send("align-cx") }
    @objc func cmdAlignR() { send("align-r") }
    @objc func cmdAlignT() { send("align-t") }
    @objc func cmdAlignCY() { send("align-cy") }
    @objc func cmdAlignB() { send("align-b") }
    @objc func toolSelect() { send("tool-select") }
    @objc func toolLine() { send("tool-line") }
    @objc func toolArrow() { send("tool-arrow") }
    @objc func toolRect() { send("tool-rect") }
    @objc func toolEllipse() { send("tool-ellipse") }
    @objc func toolCurve() { send("tool-curve") }
    @objc func toolPencil() { send("tool-pencil") }
    @objc func toolText() { send("tool-text") }

    @objc func about() {
        NSApp.orderFrontStandardAboutPanel(options: [
            .applicationName: "LazyFig",
            .init(rawValue: "Copyright"): "© 2026 LazyFig contributors · AGPL-3.0-only\n" +
                language("See Help for the license and source code.", "授權與原始碼資訊請見「說明」。")
        ])
    }

    // MARK: clipboard

    @objc func cmdCopy() { copyOrCut(false) }
    @objc func cmdCut() { copyOrCut(true) }

    private func copyOrCut(_ cut: Bool) {
        web.evaluateJavaScript("window.flCopyPayload ? flCopyPayload(\(cut)) : null") { value, _ in
            if let text = value as? String, !text.isEmpty {
                let pb = NSPasteboard.general
                pb.clearContents()
                pb.setString(text, forType: .string)
            }
        }
    }

    @objc func cmdPaste() {
        let pb = NSPasteboard.general
        var imgArg = "null"
        if let data = imageDataFromPasteboard(pb) {
            imgArg = "'\(data.base64EncodedString())'"
        }
        var textArg = "null"
        if let s = pb.string(forType: .string) {
            let escaped = s
                .replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "'", with: "\\'")
                .replacingOccurrences(of: "\n", with: "\\n")
                .replacingOccurrences(of: "\r", with: "")
            textArg = "'\(escaped)'"
        }
        js("window.flPaste && flPaste(\(imgArg), \(textArg))")
    }

    private func imageDataFromPasteboard(_ pb: NSPasteboard) -> Data? {
        if let png = pb.data(forType: .png) { return png }
        if let tiff = pb.data(forType: .tiff),
           let rep = NSBitmapImageRep(data: tiff),
           let png = rep.representation(using: .png, properties: [:]) { return png }
        // A file copied in Finder arrives as a URL rather than pixels.
        if let urls = pb.readObjects(forClasses: [NSURL.self], options: nil) as? [URL],
           let first = urls.first,
           let img = NSImage(contentsOf: first),
           let tiff = img.tiffRepresentation,
           let rep = NSBitmapImageRep(data: tiff),
           let png = rep.representation(using: .png, properties: [:]) { return png }
        return nil
    }

    // MARK: JS → native

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == appScheme,
              let body = message.body as? [String: Any], body["cmd"] as? String == "saveProject",
              let b64 = body["data"] as? String, let token = body["token"] as? String,
              !openingProject, !writingProject else {
            reply(nil, language("LazyFig is processing another file. Try again shortly.", "正在處理其他檔案，請稍後再試。"))
            return
        }
        writingProject = true
        let finish: (ProjectDestination?, String?) -> Void = { destination, error in
            self.writingProject = false
            if let file = destination {
                self.project = file
                reply(["token": file.token, "name": file.url.lastPathComponent], nil)
            } else {
                reply(nil, error)
            }
            self.openNextProject()
        }
        let write: (URL, ProjectDestination?) -> Void = { url, original in
            DispatchQueue.global(qos: .userInitiated).async {
                guard let data = Data(base64Encoded: b64), !data.isEmpty else {
                    DispatchQueue.main.async {
                        finish(nil, self.language("The project data is incomplete.", "專案資料不完整。"))
                    }
                    return
                }
                do {
                    let file: ProjectDestination
                    if let original {
                        file = try original.replace(with: data)
                    } else {
                        try data.write(to: url, options: .atomic)
                        file = try ProjectDestination(URL(fileURLWithPath: url.path))
                    }
                    DispatchQueue.main.async { finish(file, nil) }
                } catch {
                    DispatchQueue.main.async {
                        if error as? ProjectFileError == .changedOnDisk {
                            finish(nil, self.language("The original file changed on disk. Use Save As to keep both versions.",
                                                      "原檔已在其他地方變更，請使用「另存新檔」以保留兩份內容。"))
                        } else {
                            finish(nil, error.localizedDescription + self.language("\nTry Save As.", "\n請嘗試「另存新檔」。"))
                        }
                    }
                }
            }
        }
        if !token.isEmpty {
            guard let original = project, original.token == token else {
                finish(nil, language("The original project is closed. Use Save As.", "原專案已關閉，請使用「另存新檔」。"))
                return
            }
            write(original.url, original)
            return
        }
        let panel = NSSavePanel()
        panel.title = language("Save Project", "儲存專案")
        panel.nameFieldLabel = language("Save As", "另存新檔")
        panel.prompt = language("Save", "儲存")
        panel.nameFieldStringValue = body["name"] as? String ?? "LazyFig.sloth"
        panel.allowedContentTypes = [slothType]
        panel.canCreateDirectories = true
        panel.beginSheetModal(for: window) { response in
            guard response == .OK, let url = panel.url else { finish(nil, nil); return }
            write(url, nil)
        }
    }

    func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.scheme == appScheme,
              let body = message.body as? [String: Any],
              let cmd = body["cmd"] as? String else { return }
        if cmd == "language" {
            if let code = body["language"] as? String { setLanguage(code) }
            return
        }
        if cmd == "ready" { pageReady = true; openNextProject(); return }
        if cmd == "closeWindow" { window.performClose(nil); return }
        if cmd == "openProject" {
            let panel = NSOpenPanel()
            panel.title = language("Open Project", "開啟專案")
            panel.prompt = language("Open", "開啟")
            panel.allowedContentTypes = [slothType, .png, .json]
            panel.beginSheetModal(for: window) { response in
                guard response == .OK, let url = panel.url else { return }
                self.pendingProjects.append(url)
                self.openNextProject()
            }
            return
        }
        if cmd == "save" {
            let name = body["name"] as? String ?? "figure"
            let b64 = body["data"] as? String ?? ""
            guard let data = Data(base64Encoded: b64) else { return }
            let panel = NSSavePanel()
            panel.title = language("Export", "匯出")
            panel.nameFieldLabel = language("Export As", "匯出為")
            panel.prompt = language("Export", "匯出")
            panel.nameFieldStringValue = name
            panel.canCreateDirectories = true
            if let ext = name.split(separator: ".").last,
               let type = UTType(filenameExtension: String(ext)) {
                panel.allowedContentTypes = [type]
            }
            panel.beginSheetModal(for: window) { resp in
                guard resp == .OK, let url = panel.url else { return }
                do { try data.write(to: url, options: .atomic) }
                catch { self.alert(self.language("Export failed", "匯出失敗"), error.localizedDescription) }
            }
        }
    }

    private func alert(_ title: String, _ info: String) {
        let a = NSAlert()
        a.messageText = title
        a.informativeText = info
        a.addButton(withTitle: language("OK", "好"))
        a.beginSheetModal(for: window, completionHandler: nil)
    }

    // MARK: WKUIDelegate — without these, alert()/confirm() and file inputs do nothing

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert()
        a.messageText = message
        a.addButton(withTitle: language("OK", "好"))
        a.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert()
        a.messageText = message
        a.addButton(withTitle: language("OK", "好"))
        a.addButton(withTitle: language("Cancel", "取消"))
        a.beginSheetModal(for: window) { r in completionHandler(r == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.title = language("Import Files", "匯入檔案")
        panel.prompt = language("Import", "匯入")
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.beginSheetModal(for: window) { resp in
            completionHandler(resp == .OK ? panel.urls : nil)
        }
    }
}

#if NATIVE_SAVE_TEST
runNativeSaveTest()
#else
let app = NSApplication.shared
app.setActivationPolicy(.regular)
let controller = Controller()
app.delegate = controller
app.run()
#endif
