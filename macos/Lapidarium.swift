import Cocoa
import WebKit
import Network

// Self-contained loopback HTTP server: no Python, Node or external service.
final class LocalServer {
    let root: URL
    let exports: URL
    let queue = DispatchQueue(label: "Lapidarium.HTTP")
    var listener: NWListener?
    var onReady: ((URL)->Void)?
    var onError: ((String)->Void)?
    init(root: URL) {
        self.root = root
        exports = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Lapidarium/Exports", isDirectory: true)
    }
    func start() throws {
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: "127.0.0.1", port: 18765)
        let server = try NWListener(using: parameters)
        listener = server
        server.stateUpdateHandler = { [weak self] state in
            if case .ready = state { DispatchQueue.main.async { self?.onReady?(URL(string: "http://127.0.0.1:18765/")!) } }
            if case .failed(let error) = state { DispatchQueue.main.async { self?.onError?(error.localizedDescription) } }
        }
        server.newConnectionHandler = { [weak self] connection in
            guard let self = self else { return }
            connection.start(queue: self.queue)
            self.receive(connection, buffer: Data())
        }
        server.start(queue: queue)
    }
    func receive(_ connection: NWConnection, buffer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1048576) { [weak self] bytes, _, complete, error in
            guard let self = self else { return }
            var data = buffer
            if let bytes = bytes { data.append(bytes) }
            if data.count > 536900000 { self.reply(connection, status: "413 Payload Too Large", type: "text/plain", body: Data()); return }
            if let end = data.range(of: Data("\r\n\r\n".utf8)), let head = String(data: data[..<end.lowerBound], encoding: .utf8) {
                let lines = head.components(separatedBy: "\r\n")
                let request = lines[0].components(separatedBy: " ")
                var headers = [String:String]()
                for line in lines.dropFirst() {
                    if let colon = line.firstIndex(of: ":") { headers[String(line[..<colon]).lowercased()] = String(line[line.index(after: colon)...]).trimmingCharacters(in: .whitespaces) }
                }
                let length = Int(headers["content-length"] ?? "0") ?? -1
                if length < 0 || length > 536870912 { self.reply(connection, status: "413 Payload Too Large", type: "text/plain", body: Data()); return }
                if data.count >= end.upperBound + length {
                    self.handle(connection, request: request, headers: headers, body: data.subdata(in: end.upperBound..<(end.upperBound+length))); return
                }
            }
            if complete || error != nil { connection.cancel() } else { self.receive(connection, buffer: data) }
        }
    }
    func handle(_ connection: NWConnection, request: [String], headers: [String:String], body: Data) {
        guard request.count >= 2, headers["host"] == "127.0.0.1:18765" else { reply(connection,status:"403 Forbidden",type:"text/plain",body:Data());return }
        let path = String(request[1].split(separator: "?", maxSplits: 1)[0]).removingPercentEncoding ?? ""
        if request[0] == "POST" && path == "/api/save" {
            guard headers["origin"] == "http://127.0.0.1:18765", body.starts(with: [0x50,0x4b,0x03,0x04]) else { reply(connection,status:"403 Forbidden",type:"text/plain",body:Data());return }
            do {
                try FileManager.default.createDirectory(at: exports, withIntermediateDirectories: true)
                let name = "lapidarium-\(Int(Date().timeIntervalSince1970))-\(UUID().uuidString.prefix(6)).zip"
                try body.write(to: exports.appendingPathComponent(name), options: .atomic)
                let json = try JSONSerialization.data(withJSONObject: ["name":name,"url":"/exports/"+name,"directory":exports.path])
                reply(connection,type:"application/json",body:json)
            } catch { reply(connection,status:"500 Save Failed",type:"text/plain",body:Data(error.localizedDescription.utf8)) }
            return
        }
        guard request[0] == "GET" else { reply(connection,status:"405 Method Not Allowed",type:"text/plain",body:Data());return }
        let isExport = path.hasPrefix("/exports/")
        let base = isExport ? exports : root
        let relative = isExport ? String(path.dropFirst(9)) : (path == "/" ? "index.html" : String(path.dropFirst()))
        let file = base.appendingPathComponent(relative).standardizedFileURL.resolvingSymlinksInPath()
        guard file.path.hasPrefix(base.standardizedFileURL.resolvingSymlinksInPath().path + "/"), let data = try? Data(contentsOf:file) else { reply(connection,status:"404 Not Found",type:"text/plain",body:Data());return }
        let types = ["html":"text/html; charset=utf-8","js":"text/javascript","css":"text/css","png":"image/png","zip":"application/zip"]
        reply(connection,type:types[file.pathExtension] ?? "application/octet-stream",body:data)
    }
    func reply(_ connection:NWConnection,status:String="200 OK",type:String,body:Data) {
        var response = Data("HTTP/1.1 \(status)\r\nContent-Type: \(type)\r\nContent-Length: \(body.count)\r\nConnection: close\r\nCache-Control: no-cache\r\n\r\n".utf8)
        response.append(body)
        connection.send(content:response, completion:.contentProcessed { _ in connection.cancel() })
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKDownloadDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var server: LocalServer!
    var optionsWindows = [NSWindow]()
    func applicationDidFinishLaunching(_ notification: Notification) {
        let appMenu = NSMenu()
        let mainMenu = NSMenu()
        let top = NSMenuItem();top.submenu=appMenu;mainMenu.addItem(top)
        appMenu.addItem(withTitle:"À propos de Lapidarium",action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)),keyEquivalent:"")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle:"Quitter Lapidarium",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit=NSMenu(title:"Édition"),editItem=NSMenuItem();editItem.submenu=edit;mainMenu.addItem(editItem)
        for (title,selector,key) in [("Couper","cut:","x"),("Copier","copy:","c"),("Coller","paste:","v"),("Tout sélectionner","selectAll:","a")] {edit.addItem(withTitle:title,action:Selector(selector),keyEquivalent:key)}
        NSApp.mainMenu=mainMenu
        window=NSWindow(contentRect:NSRect(x:0,y:0,width:1280,height:880),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="Lapidarium";window.minSize=NSSize(width:760,height:600);window.center()
        web=WKWebView(frame:.zero,configuration:WKWebViewConfiguration());web.navigationDelegate=self;web.uiDelegate=self;window.contentView=web
        window.makeKeyAndOrderFront(nil);NSApp.activate(ignoringOtherApps:true)
        server=LocalServer(root:Bundle.main.resourceURL!.appendingPathComponent("web"))
        server.onReady = { [weak self] url in self?.web.load(URLRequest(url:url)) }
        server.onError = { message in let alert=NSAlert();alert.messageText="Impossible de démarrer Lapidarium";alert.informativeText=message;alert.runModal() }
        do {try server.start()} catch {server.onError?(error.localizedDescription)}
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard navigationAction.request.url?.host == "127.0.0.1", navigationAction.request.url?.path == "/options.html" else { return nil }
        let child = WKWebView(frame: .zero, configuration: configuration)
        child.navigationDelegate = self; child.uiDelegate = self
        let panel = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 760, height: 850), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        panel.title = "Lapidarium — Options"; panel.minSize = NSSize(width: 520, height: 500)
        panel.isReleasedWhenClosed = false; panel.contentView = child; panel.center(); panel.makeKeyAndOrderFront(nil)
        optionsWindows.append(panel)
        return child
    }
    func webViewDidClose(_ webView: WKWebView) {
        if let panel = optionsWindows.first(where: { $0.contentView === webView }) { panel.close(); optionsWindows.removeAll(where: { $0 === panel }) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){server?.listener?.cancel()}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        if action.shouldPerformDownload {decisionHandler(.download);return}
        guard let url=action.request.url else {decisionHandler(.cancel);return}
        decisionHandler(url.host == "127.0.0.1" || url.scheme == "blob" || url.scheme == "about" ? .allow : .cancel)
    }
    func webView(_ webView:WKWebView,navigationAction:WKNavigationAction,didBecome download:WKDownload){download.delegate=self}
    func webView(_ webView:WKWebView,navigationResponse:WKNavigationResponse,didBecome download:WKDownload){download.delegate=self}
    func download(_ download:WKDownload,decideDestinationUsing response:URLResponse,suggestedFilename:String,completionHandler:@escaping(URL?)->Void){
        let panel=NSSavePanel();panel.nameFieldStringValue=suggestedFilename
        panel.beginSheetModal(for:window){result in completionHandler(result == .OK ? panel.url : nil)}
    }
}
let app=NSApplication.shared
let delegate=AppDelegate()
app.setActivationPolicy(.regular)
app.delegate=delegate
app.run()
