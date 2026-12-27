//
//  HeadsUpPlugin.swift
//  NeuralConnexions: the evening heads-up ("Tomorrow: PE kit, pay £9.50 by Friday"), set by the phone itself.
//
//  JavaScript (registerPlugin("HeadsUp")):
//    status() -> { status: "allowed" | "denied" | "notAsked" }
//    request() -> { status }            iOS asks the parent once whether the app may notify them.
//    schedule({ items: [{ id, at: "2027-01-04T19:00", title, body }] }) -> { set: number }
//      Replaces every heads-up already set. Each id starts with "nc.headsup."; `at` is the phone's local time.
//    clear() -> {}                      Removes every heads-up not yet shown.
//
//  The app works out what each evening's heads-up says (src/lib/family/native.ts) and sets the next fortnight's
//  whenever the family's things change or the app opens, so nothing has to run in the background. They're local
//  notifications: nothing goes through a server, and nothing is logged.
//
//  Registered in MainViewController.swift.
//

import Capacitor
import Foundation
import UserNotifications

@objc(HeadsUpPlugin)
public class HeadsUpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HeadsUpPlugin"
    public let jsName = "HeadsUp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "schedule", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]
    static let prefix = "nc.headsup."
    static let most = 30 // iOS keeps at most 64 waiting

    static func word(_ s: UNAuthorizationStatus) -> String {
        switch s {
        case .authorized, .provisional, .ephemeral: return "allowed"
        case .notDetermined: return "notAsked"
        default: return "denied"
        }
    }

    /// "2027-01-04T19:00" as the phone's local date and time.
    static func when(_ s: String) -> DateComponents? {
        let p = s.split(whereSeparator: { $0 == "-" || $0 == "T" || $0 == ":" }).compactMap { Int($0) }
        guard p.count >= 5 else { return nil }
        return DateComponents(year: p[0], month: p[1], day: p[2], hour: p[3], minute: p[4])
    }

    @objc func status(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().getNotificationSettings { settings in
            call.resolve(["status": Self.word(settings.authorizationStatus)])
        }
    }

    @objc func request(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { granted, _ in
            call.resolve(["status": granted ? "allowed" : "denied"])
        }
    }

    @objc func schedule(_ call: CAPPluginCall) {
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
                content.threadIdentifier = "nc.headsup"
                let trigger = UNCalendarNotificationTrigger(dateMatching: parts, repeats: false)
                center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
                set += 1
            }
            call.resolve(["set": set])
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        let center = UNUserNotificationCenter.current()
        center.getPendingNotificationRequests { pending in
            let old = pending.map { $0.identifier }.filter { $0.hasPrefix(Self.prefix) }
            center.removePendingNotificationRequests(withIdentifiers: old)
            call.resolve()
        }
    }
}
