// Compiled into BOTH the app and the widget extension (@bacons/apple-targets links targets/widget/_shared/* to the
// main target too). Holds the App Group data the widget and Siri share with the app, the pending-actions queue the app
// drains into SQLite (src/features/today/widgets.ts), the Live Activity attributes, and the widget's button intents.
import ActivityKit
import AppIntents
import Foundation
import UserNotifications
import WidgetKit

enum KShared {
  static let defaultGroup = "group.com.ayushjadaun.kaizen"
  static let todayKind = "KaizenToday"

  /// SideStore renames App Groups for free Apple IDs and lists the real ones under ALTAppGroups.
  static func group() -> String {
    if let groups = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String], let first = groups.first {
      return first
    }
    // In the extension (Kaizen.app/PlugIns/<widget>.appex) also check the host app's Info.plist.
    let appURL = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
    if let app = Bundle(url: appURL),
       let groups = app.object(forInfoDictionaryKey: "ALTAppGroups") as? [String],
       let first = groups.first {
      return first
    }
    return defaultGroup
  }

  static var defaults: UserDefaults? { UserDefaults(suiteName: group()) }

  static func read<T: Decodable>(_ type: T.Type, _ key: String) -> T? {
    guard let raw = defaults?.string(forKey: key) else { return nil }
    return try? JSONDecoder().decode(type, from: Data(raw.utf8))
  }

  static func write<T: Encodable>(_ value: T, _ key: String) {
    guard let data = try? JSONEncoder().encode(value), let text = String(data: data, encoding: .utf8) else { return }
    defaults?.set(text, forKey: key)
  }

  /// Same format as dayKey() in src/database/db.ts (local, Gregorian yyyy-MM-dd).
  static func dayKey(_ date: Date = Date()) -> String {
    var cal = Calendar(identifier: .gregorian)
    cal.timeZone = TimeZone.current
    let c = cal.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0)
  }
}

/// "1.5", "3", "0.75": litres without trailing zeros.
func kLiters(_ ml: Int) -> String {
  let l = Double(ml) / 1000
  return l == l.rounded() ? String(Int(l)) : String(format: "%g", (l * 100).rounded() / 100)
}

// MARK: - Today checklist payload (key "w.today", written by the app)

/// k: "h" habit / "t" task. v: value a habit is logged with when ticked. c: tint hex.
struct KRow: Codable, Identifiable {
  let k: String
  let id: String
  let t: String
  let s: String?
  let c: String?
  let v: Int?
  var done: Bool
}

struct KWater: Codable {
  var ml: Int
  let goal: Int
  let glass: Int
}

struct KToday: Codable {
  var day: String
  var water: KWater?
  var rows: [KRow]
  var more: Int?

  /// Past midnight the app may not have run yet: habits and water start fresh, open tasks carry over.
  func on(_ date: Date) -> KToday {
    let today = KShared.dayKey(date)
    if day == today { return self }
    var next = self
    next.day = today
    next.water?.ml = 0
    next.rows = rows.map { row in
      var r = row
      if r.k == "h" { r.done = false }
      return r
    }
    return next
  }

  static func load(_ date: Date = Date()) -> KToday? {
    KShared.read(KToday.self, "w.today")?.on(date)
  }

  func save() {
    KShared.write(self, "w.today")
  }
}

/// Next few classes (key "w.classes", written by the app). n name, s/e start/end in epoch ms.
struct KClass: Codable {
  let n: String
  let s: Double
  let e: Double
}

// MARK: - Pending actions (key "q.actions"); the app applies them to SQLite when it becomes active

struct KAction: Codable {
  let t: String // "h" habit, "t" task, "w" water
  let id: String?
  let day: String
  let v: Int?
}

enum KActions {
  static let queueKey = "q.actions"

  // ponytail: read-modify-write across processes without a lock; taps are seconds apart, so a lost race is unlikely.
  static func editQueue(_ change: (inout [KAction]) -> Void) {
    var list = KShared.read([KAction].self, queueKey) ?? []
    change(&list)
    KShared.write(list, queueKey)
  }

  /// Tick / untick a checklist row: the widget redraws from the optimistic payload, the app catches up later.
  static func toggle(_ id: String) {
    guard var today = KToday.load(), let i = today.rows.firstIndex(where: { $0.id == id }) else { return }
    today.rows[i].done.toggle()
    let row = today.rows[i]
    let day = today.day
    today.save()
    editQueue { q in
      if row.k == "h" {
        q.removeAll { $0.t == "h" && $0.id == id && $0.day == day }
        q.append(KAction(t: "h", id: id, day: day, v: row.done ? (row.v ?? 1) : 0))
      } else if let j = q.firstIndex(where: { $0.t == "t" && $0.id == id }) {
        q.remove(at: j) // ticked and unticked before the app ran: nothing to do
      } else if row.done {
        q.append(KAction(t: "t", id: id, day: day, v: nil))
      }
    }
    WidgetCenter.shared.reloadTimelines(ofKind: KShared.todayKind)
  }

  /// Adds water (default: one glass). Returns the ml added and today's total, nil before the app ever wrote the payload.
  @discardableResult
  static func addWater(_ ml: Int?) -> (added: Int, water: KWater?) {
    var today = KToday.load()
    let add = max(1, ml ?? today?.water?.glass ?? 250)
    today?.water?.ml += add
    today?.save()
    let day = today?.day ?? KShared.dayKey()
    editQueue { $0.append(KAction(t: "w", id: nil, day: day, v: add)) }
    WidgetCenter.shared.reloadTimelines(ofKind: KShared.todayKind)
    return (add, today?.water)
  }
}

// MARK: - Live Activities. Keep identical to the copy in modules/kaizen-bridge/ios/KaizenBridgeModule.swift
// (ActivityKit matches the app's and the extension's types by name and Codable shape).

struct KaizenActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    var subtitle: String?
    var start: Date
    var end: Date
    var countsDown: Bool
    var pausedAt: Date?
  }

  var kind: String // "rest" | "run" | "class"
  var tint: String // hex
  var icon: String // SF Symbol
}

// MARK: - Intents behind the widget's buttons (iOS 17+). Hidden from Shortcuts.

@available(iOS 17.0, *)
struct ToggleTodayIntent: AppIntent {
  static let title: LocalizedStringResource = "Tick off"
  static let isDiscoverable: Bool = false

  @Parameter(title: "Item") var id: String

  init() {}
  init(id: String) { self.id = id }

  func perform() async throws -> some IntentResult {
    KActions.toggle(id)
    return .result()
  }
}

@available(iOS 17.0, *)
struct AddWaterIntent: AppIntent {
  static let title: LocalizedStringResource = "Add a glass of water"
  static let isDiscoverable: Bool = false

  init() {}

  func perform() async throws -> some IntentResult {
    KActions.addWater(nil)
    return .result()
  }
}

/// "Skip" on the rest-timer Live Activity. LiveActivityIntent runs in the app's process, so it can end the activity and
/// drop the pending "Rest over" alert; the workout screen reads "rest.skipped" when it comes back.
@available(iOS 17.0, *)
struct SkipRestIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Skip rest"
  static let isDiscoverable: Bool = false

  init() {}

  func perform() async throws -> some IntentResult {
    for activity in Activity<KaizenActivityAttributes>.activities where activity.attributes.kind == "rest" {
      await activity.end(nil, dismissalPolicy: .immediate)
    }
    let center = UNUserNotificationCenter.current()
    let ids = await center.pendingNotificationRequests().filter { $0.content.title == "Rest over" }.map { $0.identifier }
    center.removePendingNotificationRequests(withIdentifiers: ids)
    KShared.defaults?.set(String(Int(Date().timeIntervalSince1970 * 1000)), forKey: "rest.skipped")
    return .result()
  }
}
