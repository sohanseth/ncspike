//
//  FamilyCalendarPlugin.swift
//  NeuralConnexions: add something to the phone's calendar (only when the parent taps Add on the phone's own New
//  Event screen), and see what's already on then, for the clash check.
//
//  JavaScript (registerPlugin("FamilyCalendar")):
//    status() -> { status: "full" | "writeOnly" | "notAsked" | "denied" }
//    requestRead() -> { status }        iOS asks the parent once whether the app may see their calendar.
//    eventsBetween({ start: "2027-01-09T00:00", end: "2027-01-10T00:00" })
//      -> { events: [{ title, start, end, allDay }] }   Empty unless the parent allowed it. Nothing is kept or sent.
//    add({ title, start, end, allDay, notes?, weekdays? }) -> { saved: boolean }
//      Opens the phone's New Event screen, filled in. Nothing is added unless the parent taps Add there. On iOS 17
//      and later this needs no calendar permission. `weekdays` (0 = Monday) makes it repeat every week.
//
//  Dates are the phone's local time, "yyyy-MM-dd'T'HH:mm". Registered in MainViewController.swift.
//

import Capacitor
import EventKit
import EventKitUI
import Foundation
import UIKit

@objc(FamilyCalendarPlugin)
public class FamilyCalendarPlugin: CAPPlugin, CAPBridgedPlugin, EKEventEditViewDelegate {
    public let identifier = "FamilyCalendarPlugin"
    public let jsName = "FamilyCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestRead", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "eventsBetween", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "add", returnType: CAPPluginReturnPromise),
    ]
    private var store = EKEventStore()
    private var adding: CAPPluginCall?

    /// By raw value, so it reads the same with every SDK (3 is "authorized" before iOS 17 and "fullAccess" after).
    static func word(_ s: EKAuthorizationStatus) -> String {
        switch s.rawValue {
        case 3: return "full"
        case 4: return "writeOnly"
        case 0: return "notAsked"
        default: return "denied"
        }
    }

    static func current() -> String { word(EKEventStore.authorizationStatus(for: .event)) }

    static let local: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone.current
        f.dateFormat = "yyyy-MM-dd'T'HH:mm"
        return f
    }()

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["status": Self.current()])
    }

    @objc func requestRead(_ call: CAPPluginCall) {
        let done: (Bool, Error?) -> Void = { [weak self] _, _ in
            self?.store = EKEventStore() // a fresh store sees the calendar once it's allowed
            call.resolve(["status": Self.current()])
        }
        if #available(iOS 17.0, *) {
            store.requestFullAccessToEvents(completion: done)
        } else {
            store.requestAccess(to: .event, completion: done)
        }
    }

    @objc func eventsBetween(_ call: CAPPluginCall) {
        guard Self.current() == "full",
              let start = Self.local.date(from: call.getString("start") ?? ""),
              let end = Self.local.date(from: call.getString("end") ?? ""), end > start else {
            call.resolve(["events": [JSObject]()])
            return
        }
        let predicate = store.predicateForEvents(withStart: start, end: end, calendars: nil)
        var out: [JSObject] = []
        for e in store.events(matching: predicate).prefix(50) {
            var o = JSObject()
            o["title"] = e.title ?? ""
            o["start"] = Self.local.string(from: e.startDate)
            o["end"] = Self.local.string(from: e.endDate)
            o["allDay"] = e.isAllDay
            out.append(o)
        }
        call.resolve(["events": out])
    }

    @objc func add(_ call: CAPPluginCall) {
        guard let title = call.getString("title"), !title.isEmpty,
              let start = Self.local.date(from: call.getString("start") ?? ""),
              let end = Self.local.date(from: call.getString("end") ?? "") else {
            call.reject("A title, a start and an end are needed")
            return
        }
        let allDay = call.getBool("allDay") ?? false
        let notes = call.getString("notes") ?? ""
        let weekdays = (call.getArray("weekdays", Int.self) ?? []).filter { (0...6).contains($0) }
        let open = { [weak self] in
            DispatchQueue.main.async {
                guard let self = self, let presenter = self.bridge?.viewController else {
                    call.reject("The calendar can't be opened right now")
                    return
                }
                let event = EKEvent(eventStore: self.store)
                event.title = title
                event.startDate = start
                event.endDate = max(end, start)
                event.isAllDay = allDay
                if !notes.isEmpty { event.notes = notes }
                if !weekdays.isEmpty {
                    // 0 = Monday here; EventKit counts Sunday as 1 and Monday as 2.
                    let days = weekdays.compactMap { EKWeekday(rawValue: ($0 + 1) % 7 + 1) }.map { EKRecurrenceDayOfWeek($0) }
                    event.addRecurrenceRule(EKRecurrenceRule(
                        recurrenceWith: .weekly, interval: 1, daysOfTheWeek: days, daysOfTheMonth: nil,
                        monthsOfTheYear: nil, weeksOfTheYear: nil, daysOfTheYear: nil, setPositions: nil, end: nil))
                }
                let editor = EKEventEditViewController()
                editor.eventStore = self.store
                editor.event = event
                editor.editViewDelegate = self
                self.adding?.resolve(["saved": false]) // an earlier one left open
                self.adding = call
                presenter.present(editor, animated: true)
            }
        }
        if #available(iOS 17.0, *) {
            open() // the New Event screen runs outside the app: no permission needed
        } else if Self.current() == "notAsked" {
            store.requestAccess(to: .event) { _, _ in open() }
        } else {
            open()
        }
    }

    public func eventEditViewController(_ controller: EKEventEditViewController,
                                        didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true)
        adding?.resolve(["saved": action == .saved])
        adding = nil
    }
}
