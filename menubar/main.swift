// Second Brain — Menu bar quick capture
//
// Status bar icon → popover with text field + priority buttons.
// Tasks are appended to a JSON file in Application Support and exposed
// via a tiny HTTP server on localhost so Second Brain (Pake/Tauri) can
// poll and import them.

import Cocoa
import Foundation
import Network
import UserNotifications

let DATA_DIR: URL = {
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
    return base.appendingPathComponent("SecondBrain", isDirectory: true)
}()
let PENDING_FILE = DATA_DIR.appendingPathComponent("pending.json")
let SERVER_PORT: UInt16 = 38731

// MARK: - Storage

func ensureDataDir() {
    try? FileManager.default.createDirectory(at: DATA_DIR, withIntermediateDirectories: true)
}

func loadPending() -> [[String: Any]] {
    guard let data = try? Data(contentsOf: PENDING_FILE),
          let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]]
    else { return [] }
    return arr
}

func savePending(_ items: [[String: Any]]) {
    guard let data = try? JSONSerialization.data(withJSONObject: items, options: [.prettyPrinted]) else { return }
    try? data.write(to: PENDING_FILE, options: [.atomic])
}

func addPending(title: String, priority: Int) {
    var items = loadPending()
    let item: [String: Any] = [
        "id": UUID().uuidString,
        "title": title,
        "priority": priority,
        "createdAt": Int(Date().timeIntervalSince1970 * 1000)
    ]
    items.append(item)
    savePending(items)
}

// MARK: - HTTP server

final class HTTPServer {
    private var listener: NWListener?
    private let port: NWEndpoint.Port

    init(port: UInt16) {
        self.port = NWEndpoint.Port(rawValue: port)!
    }

    func start() {
        do {
            let params = NWParameters.tcp
            listener = try NWListener(using: params, on: port)
            listener?.newConnectionHandler = { [weak self] conn in
                self?.handle(conn)
            }
            listener?.start(queue: .main)
            NSLog("SecondBrainMenu: HTTP server listening on \(port)")
        } catch {
            NSLog("SecondBrainMenu: HTTP server failed: \(error)")
        }
    }

    private func handle(_ conn: NWConnection) {
        conn.start(queue: .main)
        conn.receive(minimumIncompleteLength: 1, maximumLength: 65536) { data, _, _, _ in
            let req = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let firstLine = req.components(separatedBy: "\r\n").first ?? ""

            let response: String
            if firstLine.hasPrefix("OPTIONS") {
                response = "HTTP/1.1 204 No Content\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                    "Access-Control-Allow-Headers: *\r\n" +
                    "Content-Length: 0\r\n\r\n"
            } else if firstLine.hasPrefix("GET /pending") {
                let items = loadPending()
                savePending([])
                let body = (try? String(data: JSONSerialization.data(withJSONObject: items), encoding: .utf8)) ?? "[]"
                response = "HTTP/1.1 200 OK\r\n" +
                    "Access-Control-Allow-Origin: *\r\n" +
                    "Content-Type: application/json; charset=utf-8\r\n" +
                    "Cache-Control: no-store\r\n" +
                    "Content-Length: \(body.utf8.count)\r\n\r\n\(body)"
            } else if firstLine.hasPrefix("GET /health") {
                let body = "ok"
                response = "HTTP/1.1 200 OK\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: \(body.utf8.count)\r\n\r\n\(body)"
            } else {
                response = "HTTP/1.1 404 Not Found\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\n\r\n"
            }
            conn.send(content: response.data(using: .utf8), completion: .contentProcessed { _ in
                conn.cancel()
            })
        }
    }
}

// MARK: - Quick capture view

final class QuickCaptureViewController: NSViewController, NSTextFieldDelegate {
    var textField: NSTextField!
    var priorityButtons: [NSButton] = []
    var currentPriority: Int = 0
    var statusLabel: NSTextField!
    weak var delegate: AppDelegate?

    override func loadView() {
        let v = NSView(frame: NSRect(x: 0, y: 0, width: 340, height: 158))

        let title = NSTextField(labelWithString: "Nuovo task")
        title.font = NSFont.systemFont(ofSize: 13, weight: .semibold)
        title.frame = NSRect(x: 16, y: 124, width: 200, height: 18)
        v.addSubview(title)

        textField = NSTextField(frame: NSRect(x: 16, y: 84, width: 308, height: 32))
        textField.placeholderString = "Cosa devi fare?"
        textField.font = NSFont.systemFont(ofSize: 14)
        textField.bezelStyle = .roundedBezel
        textField.target = self
        textField.action = #selector(submit)
        textField.delegate = self
        v.addSubview(textField)

        let pLabel = NSTextField(labelWithString: "Priorità")
        pLabel.font = NSFont.systemFont(ofSize: 11)
        pLabel.textColor = .secondaryLabelColor
        pLabel.frame = NSRect(x: 16, y: 50, width: 60, height: 16)
        v.addSubview(pLabel)

        let labels = ["–", "P1", "P2", "P3"]
        var x: CGFloat = 76
        for (i, lbl) in labels.enumerated() {
            let b = NSButton(title: lbl, target: self, action: #selector(priorityTapped(_:)))
            b.tag = i
            b.bezelStyle = .recessed
            b.setButtonType(.pushOnPushOff)
            b.font = NSFont.systemFont(ofSize: 12, weight: .medium)
            b.frame = NSRect(x: x, y: 44, width: 50, height: 28)
            if i == 0 { b.state = .on }
            priorityButtons.append(b)
            v.addSubview(b)
            x += 56
        }

        let hint = NSTextField(labelWithString: "Invio per salvare · Esc per chiudere")
        hint.font = NSFont.systemFont(ofSize: 10)
        hint.textColor = .tertiaryLabelColor
        hint.frame = NSRect(x: 16, y: 14, width: 220, height: 14)
        v.addSubview(hint)

        statusLabel = NSTextField(labelWithString: "")
        statusLabel.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        statusLabel.textColor = .systemGreen
        statusLabel.alignment = .right
        statusLabel.frame = NSRect(x: 200, y: 14, width: 124, height: 14)
        v.addSubview(statusLabel)

        self.view = v
    }

    func focusInput() {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { [weak self] in
            self?.view.window?.makeKey()
            self?.view.window?.makeFirstResponder(self?.textField)
        }
    }

    @objc func priorityTapped(_ sender: NSButton) {
        currentPriority = sender.tag
        for b in priorityButtons { b.state = (b == sender) ? .on : .off }
    }

    @objc func submit() {
        let title = textField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { return }
        addPending(title: title, priority: currentPriority)
        textField.stringValue = ""

        // Flash confirmation
        statusLabel.stringValue = "✓ Salvato"
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
            self?.statusLabel.stringValue = ""
        }

        // Reset priority
        currentPriority = 0
        for (i, b) in priorityButtons.enumerated() { b.state = (i == 0) ? .on : .off }

        // Optional system notification
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            guard settings.authorizationStatus == .authorized else { return }
            let content = UNMutableNotificationContent()
            content.title = "Second Brain"
            content.body = "Task aggiunto: \(title)"
            let req = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
            center.add(req)
        }
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy commandSelector: Selector) -> Bool {
        if commandSelector == #selector(NSResponder.cancelOperation(_:)) {
            delegate?.closePopover()
            return true
        }
        return false
    }
}

// MARK: - App delegate

let SECOND_BRAIN_BUNDLE_ID = "com.pake.a94c960"
let STARTUP_GRACE_SECONDS: TimeInterval = 20
let MISS_CHECK_INTERVAL: TimeInterval = 4

final class AppDelegate: NSObject, NSApplicationDelegate {
    var statusItem: NSStatusItem!
    var popover: NSPopover!
    var server: HTTPServer!
    var vc: QuickCaptureViewController!
    var monitor: Any?
    var processTimer: Timer?
    var startupDate = Date()
    var consecutiveMisses = 0

    func applicationDidFinishLaunching(_ notification: Notification) {
        ensureDataDir()

        // Ask permission for notifications
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }

        server = HTTPServer(port: SERVER_PORT)
        server.start()

        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        if let button = statusItem.button {
            if let iconPath = Bundle.main.path(forResource: "icon", ofType: "png"),
               let image = NSImage(contentsOfFile: iconPath) {
                image.size = NSSize(width: 18, height: 18)
                image.isTemplate = false
                button.image = image
            } else {
                button.title = "🧠"
            }
            button.target = self
            button.action = #selector(togglePopover(_:))
        }

        vc = QuickCaptureViewController()
        vc.delegate = self
        popover = NSPopover()
        popover.behavior = .transient
        popover.contentViewController = vc
        popover.contentSize = NSSize(width: 340, height: 158)

        // Observe Second Brain quit events for immediate exit
        NSWorkspace.shared.notificationCenter.addObserver(
            self,
            selector: #selector(workspaceAppTerminated(_:)),
            name: NSWorkspace.didTerminateApplicationNotification,
            object: nil
        )

        // Polling check as a safety net
        processTimer = Timer.scheduledTimer(withTimeInterval: MISS_CHECK_INTERVAL, repeats: true) { [weak self] _ in
            self?.checkSecondBrainAlive()
        }
    }

    @objc func workspaceAppTerminated(_ note: Notification) {
        guard let app = note.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication else { return }
        NSLog("SecondBrainMenu: app terminated bundle=\(app.bundleIdentifier ?? "nil") name=\(app.localizedName ?? "nil")")
        let bid = app.bundleIdentifier ?? ""
        if bid == SECOND_BRAIN_BUNDLE_ID
            || bid.hasPrefix("com.pake.")
            || app.localizedName == "Second Brain" {
            NSLog("SecondBrainMenu: Second Brain terminated → quitting")
            NSApp.terminate(nil)
        }
    }

    func isSecondBrainRunning() -> Bool {
        let apps = NSWorkspace.shared.runningApplications
        return apps.contains { app in
            if app.bundleIdentifier == SECOND_BRAIN_BUNDLE_ID { return true }
            // Fallback: match by localized name (in case bundle id changes between rebuilds)
            if app.localizedName == "Second Brain" { return true }
            return false
        }
    }

    func checkSecondBrainAlive() {
        let alive = isSecondBrainRunning()
        if alive {
            if consecutiveMisses > 0 { NSLog("SecondBrainMenu: SB alive again, miss reset") }
            consecutiveMisses = 0
            return
        }
        if Date().timeIntervalSince(startupDate) < STARTUP_GRACE_SECONDS {
            NSLog("SecondBrainMenu: SB not found but still in grace")
            return
        }
        consecutiveMisses += 1
        NSLog("SecondBrainMenu: SB not found, miss=\(consecutiveMisses)")
        if consecutiveMisses >= 2 {
            NSLog("SecondBrainMenu: → quitting")
            NSApp.terminate(nil)
        }
    }

    @objc func togglePopover(_ sender: AnyObject?) {
        if popover.isShown {
            closePopover()
        } else {
            showPopover()
        }
    }

    func showPopover() {
        guard let button = statusItem.button else { return }
        popover.show(relativeTo: button.bounds, of: button, preferredEdge: .minY)
        NSApp.activate(ignoringOtherApps: true)
        vc.focusInput()
    }

    func closePopover() {
        popover.performClose(nil)
    }
}

// MARK: - Run

let app = NSApplication.shared
app.setActivationPolicy(.accessory) // hide from Dock and Cmd+Tab
let delegate = AppDelegate()
app.delegate = delegate
app.run()
