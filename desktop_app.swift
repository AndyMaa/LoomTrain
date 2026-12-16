import Cocoa
import Foundation
import WebKit

final class LoomTrainAppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var retryCount = 0
    private var downloadDestMap: [ObjectIdentifier: URL] = [:]
    private var serverProcess: Process?

    private let port: Int = 8787
    private let targetURL: String
    private let iconPath: String

    init(targetURL: String, iconPath: String) {
        self.targetURL = targetURL
        self.iconPath = iconPath
        super.init()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.regular)

        if !iconPath.isEmpty, let img = NSImage(contentsOfFile: iconPath) {
            NSApp.applicationIconImage = img
        } else if let resPath = Bundle.main.path(forResource: "AppIcon", ofType: "icns"),
                  let img = NSImage(contentsOfFile: resPath) {
            NSApp.applicationIconImage = img
        }

        buildMainMenu()
        buildMainWindow()
        showWarmSplash()

        NSApp.activate(ignoringOtherApps: true)
        window.makeKeyAndOrderFront(nil)

        ensureBackendAndLoad()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    func applicationWillTerminate(_ notification: Notification) {
        if let proc = serverProcess, proc.isRunning {
            proc.terminate()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag {
            window.makeKeyAndOrderFront(nil)
        }
        NSApp.activate(ignoringOtherApps: true)
        return true
    }

    // MARK: - 内置后台自启（让 /Applications/LoomTrain.app 完全独立，像标准 DMG 应用一样双击即用）

    private func runtimeDir() -> URL {
        let fm = FileManager.default
        let base = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Library/Application Support")
        let dir = base.appendingPathComponent("LoomTrain", isDirectory: true)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    private func isBackendHealthy() -> Bool {
        guard let url = URL(string: "http://127.0.0.1:\(port)/api/health") else { return false }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 0.7)
        req.httpMethod = "GET"
        let sem = DispatchSemaphore(value: 0)
        var ok = false
        URLSession.shared.dataTask(with: req) { data, resp, _ in
            if let http = resp as? HTTPURLResponse, http.statusCode == 200,
               let data = data, let text = String(data: data, encoding: .utf8),
               text.contains("1.0.0") || text.contains("\"ok\": true") || text.contains("\"ok\":true") {
                ok = true
            }
            sem.signal()
        }.resume()
        _ = sem.wait(timeout: .now() + 0.9)
        return ok
    }

    private func findPythonWithPillow() -> String? {
        let candidates = [
            "/Library/Frameworks/Python.framework/Versions/3.10/bin/python3",
            "/Library/Frameworks/Python.framework/Versions/3.11/bin/python3",
            "/Library/Frameworks/Python.framework/Versions/3.12/bin/python3",
            "/opt/homebrew/bin/python3",
            "/usr/local/bin/python3",
            "/usr/bin/python3"
        ]
        let fm = FileManager.default
        for py in candidates where fm.isExecutableFile(atPath: py) {
            let p = Process()
            p.executableURL = URL(fileURLWithPath: py)
            p.arguments = ["-c", "import PIL"]
            p.standardOutput = Pipe()
            p.standardError = Pipe()
            do {
                try p.run()
                p.waitUntilExit()
                if p.terminationStatus == 0 {
                    return py
                }
            } catch {
                continue
            }
        }
        return nil
    }

    private func findServerScript() -> String? {
        let fm = FileManager.default
        if let resPath = Bundle.main.resourcePath {
            let bundled = (resPath as NSString).appendingPathComponent("backend/server.py")
            if fm.fileExists(atPath: bundled) {
                return bundled
            }
        }
        let runtimeCopy = runtimeDir().appendingPathComponent("backend/server.py").path
        if fm.fileExists(atPath: runtimeCopy) {
            return runtimeCopy
        }
        let bundleParent = URL(fileURLWithPath: Bundle.main.bundlePath).deletingLastPathComponent()
        let siblingPath = bundleParent.appendingPathComponent("server.py").path
        if fm.fileExists(atPath: siblingPath) {
            return siblingPath
        }
        return nil
    }

    private func killOldServerIfAny() {
        let p = Process()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/pkill")
        p.arguments = ["-f", "server.py"]
        p.standardOutput = Pipe()
        p.standardError = Pipe()
        try? p.run()
        p.waitUntilExit()
    }

    private func ensureBackendAndLoad() {
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            if self.isBackendHealthy() {
                DispatchQueue.main.async { self.loadAppPage() }
                return
            }

            guard let py = self.findPythonWithPillow(), let script = self.findServerScript() else {
                DispatchQueue.main.async {
                    self.showBootError("未找到 Python 3 (Pillow) 或后端脚本。\n请先确认已安装 Pillow：python3 -m pip install pillow")
                }
                return
            }

            self.killOldServerIfAny()
            Thread.sleep(forTimeInterval: 0.25)

            let logURL = self.runtimeDir().appendingPathComponent("server.log")
            FileManager.default.createFile(atPath: logURL.path, contents: nil)
            let proc = Process()
            proc.executableURL = URL(fileURLWithPath: py)
            proc.arguments = [script]
            var env = ProcessInfo.processInfo.environment
            env["LOOMTRAIN_PORT"] = String(self.port)
            env["PATH"] = "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:" + (env["PATH"] ?? "")
            proc.environment = env
            if let fh = try? FileHandle(forWritingTo: logURL) {
                fh.seekToEndOfFile()
                proc.standardOutput = fh
                proc.standardError = fh
            }
            do {
                try proc.run()
                self.serverProcess = proc
            } catch {
                DispatchQueue.main.async {
                    self.showBootError("无法启动本地训练引擎：\(error.localizedDescription)")
                }
                return
            }

            for _ in 0..<45 {
                if self.isBackendHealthy() {
                    DispatchQueue.main.async { self.loadAppPage() }
                    return
                }
                Thread.sleep(forTimeInterval: 0.15)
            }

            DispatchQueue.main.async {
                self.loadAppPage()
            }
        }
    }

    private func showWarmSplash() {
        let html = """
        <!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>
        html,body{margin:0;height:100%;background:#f4f2ed;color:#1b1a18;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;display:grid;place-items:center;}
        .box{text-align:center;padding:28px 36px;background:#fff;border:1px solid rgba(27,26,24,.09);border-radius:18px;box-shadow:0 12px 32px rgba(27,26,24,.08);}
        .dot{width:12px;height:12px;border-radius:50%;background:#2457d6;margin:0 auto 14px;animation:p 1s ease-in-out infinite alternate;}
        @keyframes p{from{transform:scale(.82);opacity:.5}to{transform:scale(1.15);opacity:1}}
        h2{margin:0 0 6px;font-size:17px;font-weight:600}p{margin:0;font-size:13px;color:#5a5751}
        </style></head><body><div class="box"><div class="dot"></div><h2>LoomTrain 正在启动</h2><p>正在初始化本地可视化训练引擎…</p></div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    private func showBootError(_ msg: String) {
        let alert = NSAlert()
        alert.alertStyle = .critical
        alert.messageText = "LoomTrain 启动提示"
        alert.informativeText = msg
        alert.addButton(withTitle: "好")
        alert.runModal()
    }

    // MARK: - 窗口与原生菜单

    private func buildMainWindow() {
        let screenFrame = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let initW = min(1380.0, max(1060.0, screenFrame.width * 0.92))
        let initH = min(880.0, max(680.0, screenFrame.height * 0.90))
        let originX = screenFrame.origin.x + (screenFrame.width - initW) / 2.0
        let originY = screenFrame.origin.y + (screenFrame.height - initH) / 2.0

        let rect = NSRect(x: originX, y: originY, width: initW, height: initH)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "LoomTrain — 可视化 AI 模型训练台"
        window.minSize = NSSize(width: 960, height: 640)
        window.backgroundColor = NSColor(red: 0.957, green: 0.949, blue: 0.929, alpha: 1.0)
        window.isReleasedWhenClosed = false
        window.setFrameAutosaveName("LoomTrainMainWindowV1")

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")

        webView = WKWebView(frame: window.contentView?.bounds ?? rect, configuration: cfg)
        webView.autoresizingMask = [.width, .height]
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = false
        if #available(macOS 12.0, *) {
            webView.setValue(false, forKey: "drawsBackground")
        }

        window.contentView = webView
    }

    private func buildMainMenu() {
        let mainMenu = NSMenu()

        // 1. App 菜单
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu(title: "LoomTrain")
        appMenu.addItem(withTitle: "关于 LoomTrain", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "在浏览器中打开", action: #selector(openInBrowser(_:)), keyEquivalent: "B")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "隐藏 LoomTrain", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "退出 LoomTrain", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        // 2. 编辑菜单（保证 WKWebView 内 Cmd+C / Cmd+V / Cmd+A / Cmd+Z 全部可用）
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        // 3. 显示菜单
        let viewItem = NSMenuItem()
        mainMenu.addItem(viewItem)
        let viewMenu = NSMenu(title: "显示")
        viewMenu.addItem(withTitle: "重新加载", action: #selector(reloadPage(_:)), keyEquivalent: "r")
        viewMenu.addItem(NSMenuItem.separator())
        viewMenu.addItem(withTitle: "实际大小", action: #selector(resetZoom(_:)), keyEquivalent: "0")
        viewMenu.addItem(withTitle: "放大", action: #selector(zoomIn(_:)), keyEquivalent: "=")
        viewMenu.addItem(withTitle: "缩小", action: #selector(zoomOut(_:)), keyEquivalent: "-")
        viewMenu.addItem(NSMenuItem.separator())
        let fsItem = viewMenu.addItem(withTitle: "进入全屏", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        fsItem.keyEquivalentModifierMask = [.control, .command]
        viewItem.submenu = viewMenu

        // 4. 窗口菜单
        let winItem = NSMenuItem()
        mainMenu.addItem(winItem)
        let winMenu = NSMenu(title: "窗口")
        winMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        winMenu.addItem(withTitle: "关闭窗口", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = winMenu

        NSApp.mainMenu = mainMenu
        NSApp.windowsMenu = winMenu
    }

    private func loadAppPage() {
        guard let url = URL(string: targetURL) else { return }
        let req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        webView.load(req)
    }

    @objc private func reloadPage(_ sender: Any?) {
        loadAppPage()
    }

    @objc private func zoomIn(_ sender: Any?) {
        webView.pageZoom = min(1.8, webView.pageZoom + 0.1)
    }

    @objc private func zoomOut(_ sender: Any?) {
        webView.pageZoom = max(0.65, webView.pageZoom - 0.1)
    }

    @objc private func resetZoom(_ sender: Any?) {
        webView.pageZoom = 1.0
    }

    @objc private func openInBrowser(_ sender: Any?) {
        if let url = URL(string: targetURL) {
            NSWorkspace.shared.open(url)
        }
    }

    private func isLocalURL(_ url: URL) -> Bool {
        guard let scheme = url.scheme?.lowercased() else { return true }
        if scheme == "about" || scheme == "blob" || scheme == "data" || scheme == "file" {
            return true
        }
        let host = (url.host ?? "").lowercased()
        return host == "127.0.0.1" || host == "localhost"
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        if let url = navigationAction.request.url, !isLocalURL(url) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if retryCount < 16 {
            retryCount += 1
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
                self?.loadAppPage()
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        retryCount = 0
    }

    // MARK: - WKUIDelegate

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url {
            if isLocalURL(url) {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.resolvesAliases = true
        panel.beginSheetModal(for: window) { resp in
            if resp == .OK {
                completionHandler(panel.urls)
            } else {
                completionHandler(nil)
            }
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = "LoomTrain"
        alert.informativeText = message
        alert.addButton(withTitle: "好")
        alert.beginSheetModal(for: window) { _ in
            completionHandler()
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = "LoomTrain"
        alert.informativeText = message
        alert.addButton(withTitle: "确定")
        alert.addButton(withTitle: "取消")
        alert.beginSheetModal(for: window) { resp in
            completionHandler(resp == .alertFirstButtonReturn)
        }
    }

    // MARK: - WKDownloadDelegate

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let dlDir = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Downloads")
        let safeName = suggestedFilename.isEmpty ? "loomtrain_export.zip" : suggestedFilename
        var dest = dlDir.appendingPathComponent(safeName)
        var idx = 1
        let stem = dest.deletingPathExtension().lastPathComponent
        let ext = dest.pathExtension
        while FileManager.default.fileExists(atPath: dest.path) {
            let nextName = ext.isEmpty ? "\(stem)_\(idx)" : "\(stem)_\(idx).\(ext)"
            dest = dlDir.appendingPathComponent(nextName)
            idx += 1
        }
        downloadDestMap[ObjectIdentifier(download)] = dest
        completionHandler(dest)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let dest = downloadDestMap.removeValue(forKey: ObjectIdentifier(download)) {
            NSWorkspace.shared.activateFileViewerSelecting([dest])
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadDestMap.removeValue(forKey: ObjectIdentifier(download))
    }
}

let args = CommandLine.arguments
let urlArg = (args.count > 1 && args[1].hasPrefix("http")) ? args[1] : "http://127.0.0.1:8787/"
let iconArg = (args.count > 2 && !args[2].hasPrefix("-")) ? args[2] : ""

let app = NSApplication.shared
let delegate = LoomTrainAppDelegate(targetURL: urlArg, iconPath: iconArg)
app.delegate = delegate
withExtendedLifetime(delegate) {
    app.run()
}
