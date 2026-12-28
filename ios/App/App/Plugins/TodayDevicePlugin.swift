//
//  TodayDevicePlugin.swift
//  NeuralConnexions: the Today pilot's private vault, its reminders and the share sheet (assignment 06).
//
//  JavaScript (registerPlugin("TodayDevice"), used by src/lib/today/pilot-device.ts):
//    read({ context }) -> { json: string | null }
//    write({ context, json }) -> {}
//    erase({ context }) -> {}
//    remind({ items: [{ id, at: "2027-01-12T14:15", title, body }] }) -> { set: number }
//      Replaces every reminder whose id starts with "nc.today." (Your week's "nc.headsup." ones are never touched).
//    share({ text }) -> { completed: boolean }
//      The system share sheet. `completed` only says the parent picked something; it never means sent or delivered.
//
//  The vault is one file per space ("device", or "account-…" while signed in) in Application Support/Today, written
//  with complete file protection (unreadable while the phone is locked) and excluded from backups. Space names are
//  [a-z0-9-]{1,64}, so no other file can be reached. Nothing here uses the network, and nothing is logged.
//
//  Registered in MainViewController.swift.
//

import Capacitor
import Foundation
import UIKit
import UserNotifications

@objc(TodayDevicePlugin)
public class TodayDevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TodayDevicePlugin"
    public let jsName = "TodayDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "write", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "erase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remind", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
    ]
    static let prefix = "nc.today."
    static let most = 20

    /// Application Support/Today: protected, and left out of backups.
    static func folder() throws -> URL {
        let base = try FileManager.default.url(
            for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var dir = base.appendingPathComponent("Today", isDirectory: true)
        if !FileManager.default.fileExists(atPath: dir.path) {
            try FileManager.default.createDirectory(
                at: dir, withIntermediateDirectories: true,
                attributes: [.protectionKey: FileProtectionType.complete])
        }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try dir.setResourceValues(values)
        return dir
    }

    static func file(_ context: String?) -> URL? {
        guard let c = context, c.range(of: "^[a-z0-9-]{1,64}$", options: .regularExpression) != nil,
              let dir = try? folder() else { return nil }
        return dir.appendingPathComponent("\(c).json", isDirectory: false)
    }

    @objc func read(_ call: CAPPluginCall) {
        guard let url = Self.file(call.getString("context")) else {
            call.reject("That space name isn't allowed.")
            return
        }
        guard FileManager.default.fileExists(atPath: url.path) else {
            call.resolve(["json": NSNull()])
            return
        }
        do {
            call.resolve(["json": try String(contentsOf: url, encoding: .utf8)])
        } catch {
            call.reject("Today couldn't be read. Is the phone unlocked?")
        }
    }

    @objc func write(_ call: CAPPluginCall) {
        guard let url = Self.file(call.getString("context")) else {
            call.reject("That space name isn't allowed.")
            return
        }
        guard let json = call.getString("json"), let data = json.data(using: .utf8) else {
            call.reject("Nothing to save.")
            return
        }
        do {
            try data.write(to: url, options: [.atomic, .completeFileProtection])
            call.resolve()
        } catch {
            call.reject("Today couldn't be saved. Is the phone unlocked?")
        }
    }

    @objc func erase(_ call: CAPPluginCall) {
        guard let url = Self.file(call.getString("context")) else {
            call.reject("That space name isn't allowed.")
            return
        }
        try? FileManager.default.removeItem(at: url)
        call.resolve()
    }

    /// "2027-01-12T14:15" as the phone's local date and time.
    static func when(_ s: String) -> DateComponents? {
        let p = s.split(whereSeparator: { $0 == "-" || $0 == "T" || $0 == ":" }).compactMap { Int($0) }
        guard p.count >= 5 else { return nil }
        return DateComponents(year: p[0], month: p[1], day: p[2], hour: p[3], minute: p[4])
    }

    @objc func remind(_ call: CAPPluginCall) {
        let items = call.getArray("items", JSObject.self) ?? []
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let old = pending.map { $0.identifier }.filter { $0.hasPrefix(Self.prefix) }
            center.removePendingNotificationRequests(withIdentifiers: old)
            var set = 0
            for item in items.prefix(Self.most) {
                guard let id = item["id"] as? String, id.hasPrefix(Self.prefix),
                      let at = item["at"] as? String, let parts = Self.when(at),
                      let title = item["title"] as? String, !title.isEmpty,
                      let body = item["body"] as? String else { continue }
                let content = UNMutableNotificationContent()
                content.title = title
                content.body = body
                content.sound = .default
                content.threadIdentifier = "nc.today"
                let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
                set += 1
            }
            call.resolve(["set": set])
        }
    }

    @objc func share(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else {
            call.reject("Nothing to share.")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let root = self?.bridge?.viewController else {
                call.reject("The share sheet isn't available.")
                return
            }
            let host = root.presentedViewController ?? root
            let sheet = UIActivityViewController(activityItems: [text], applicationActivities: nil)
            var answered = false
            sheet.completionWithItemsHandler = { _, completed, _, _ in
                if answered { return }
                answered = true
                call.resolve(["completed": completed])
            }
            if let pop = sheet.popoverPresentationController {
                pop.sourceView = host.view
                pop.sourceRect = CGRect(x: host.view.bounds.midX, y: host.view.bounds.maxY - 80, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            host.present(sheet, animated: true)
        }
    }
}
