// Siri & Shortcuts. Copied into the MAIN app target by plugins/with-kaizen-siri.js: App Shortcuts are only read
// from the app bundle's App Intents metadata, which Xcode extracts from the app target's own sources (not from
// CocoaPods modules). Uses the App Group helpers in targets/widget/_shared/KaizenShared.swift (also in this target).
import ActivityKit
import AppIntents
import Foundation
import UserNotifications

/// "1 min 30 s", "45 s", "2 min".
private func kSpoken(_ seconds: Int) -> String {
  let m = seconds / 60, s = seconds % 60
  if m == 0 { return "\(s) s" }
  return s == 0 ? "\(m) min" : "\(m) min \(s) s"
}

@available(iOS 17.0, *)
struct LogWaterIntent: AppIntent {
  static let title: LocalizedStringResource = "Log water"

  @Parameter(title: "Amount (ml)") var amount: Int?

  init() {}

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let r = KActions.addWater(amount)
    guard let w = r.water else {
      return .result(dialog: IntentDialog(stringLiteral: "Logged \(r.added) ml."))
    }
    return .result(dialog: IntentDialog(stringLiteral: "Logged \(r.added) ml. \(kLiters(w.ml)) of \(kLiters(w.goal)) L today."))
  }
}

@available(iOS 17.0, *)
struct NextClassIntent: AppIntent {
  static let title: LocalizedStringResource = "Next class"

  init() {}

  func perform() async throws -> some IntentResult & ProvidesDialog {
    return .result(dialog: IntentDialog(stringLiteral: Self.answer(now: Date())))
  }

  static func answer(now: Date) -> String {
    guard let list = KShared.read([KClass].self, "w.classes") else {
      return "Open Kaizen once so I can see your timetable."
    }
    let nowMs = now.timeIntervalSince1970 * 1000
    guard let c = list.first(where: { $0.e > nowMs }) else {
      return "No classes coming up. Enjoy the break."
    }
    let start = Date(timeIntervalSince1970: c.s / 1000)
    let end = Date(timeIntervalSince1970: c.e / 1000)
    let time = DateFormatter()
    time.dateStyle = .none
    time.timeStyle = .short
    if start <= now {
      return "\(c.n) is on now, until \(time.string(from: end))."
    }
    let cal = Calendar.current
    if cal.isDate(start, inSameDayAs: now) {
      let mins = Int(start.timeIntervalSince(now) / 60)
      return mins < 60
        ? "\(c.n) at \(time.string(from: start)), in \(max(mins, 1)) min."
        : "\(c.n) at \(time.string(from: start))."
    }
    let day = DateFormatter()
    day.dateFormat = "EEEE"
    let when = cal.isDateInTomorrow(start) ? "tomorrow" : day.string(from: start)
    return "\(c.n), \(when) at \(time.string(from: start))."
  }
}

/// Starts the rest-timer Live Activity from Siri without opening the app (LiveActivityIntent runs in the app's
/// process in the background), plus the same "Rest over" alert the workout screen schedules.
@available(iOS 17.0, *)
struct StartRestTimerIntent: LiveActivityIntent {
  static let title: LocalizedStringResource = "Start rest timer"

  @Parameter(title: "Seconds") var seconds: Int?

  init() {}

  func perform() async throws -> some IntentResult & ProvidesDialog {
    let last = Int(KShared.defaults?.string(forKey: "rest.last") ?? "") ?? 90
    let total = min(max(seconds ?? last, 5), 3600)
    let now = Date()
    let end = now.addingTimeInterval(Double(total))
    let state = KaizenActivityAttributes.ContentState(
      title: "Rest", subtitle: "Next set when it hits zero", start: now, end: end, countsDown: true, pausedAt: nil
    )
    let content = ActivityContent(state: state, staleDate: end)
    let running = Activity<KaizenActivityAttributes>.activities.first {
      $0.attributes.kind == "rest" && ($0.activityState == .active || $0.activityState == .stale)
    }
    if let running {
      await running.update(content)
    } else {
      let tint = KShared.defaults?.string(forKey: "tint") ?? "#C6F432"
      _ = try? Activity<KaizenActivityAttributes>.request(
        attributes: KaizenActivityAttributes(kind: "rest", tint: tint, icon: "timer"), content: content, pushType: nil
      )
    }
    KShared.defaults?.set(String(Int(end.timeIntervalSince1970 * 1000)), forKey: "rest.end")

    let center = UNUserNotificationCenter.current()
    let alert = UNMutableNotificationContent()
    alert.title = "Rest over"
    alert.body = "Next set. Go."
    alert.sound = .default
    center.removePendingNotificationRequests(withIdentifiers: ["kaizen.rest"])
    let trigger = UNTimeIntervalNotificationTrigger(timeInterval: Double(total), repeats: false)
    try? await center.add(UNNotificationRequest(identifier: "kaizen.rest", content: alert, trigger: trigger))

    return .result(dialog: IntentDialog(stringLiteral: "Resting \(kSpoken(total)). I'll tell you when to go."))
  }
}

@available(iOS 17.0, *)
struct KaizenShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LogWaterIntent(),
      phrases: [
        "Log water in \(.applicationName)",
        "Add a glass of water in \(.applicationName)",
        "\(.applicationName) log water",
      ],
      shortTitle: "Log water",
      systemImageName: "drop.fill"
    )
    AppShortcut(
      intent: NextClassIntent(),
      phrases: [
        "What's my next class in \(.applicationName)",
        "Next class in \(.applicationName)",
        "When is my next class in \(.applicationName)",
      ],
      shortTitle: "Next class",
      systemImageName: "graduationcap.fill"
    )
    AppShortcut(
      intent: StartRestTimerIntent(),
      phrases: [
        "Start rest timer in \(.applicationName)",
        "Start a rest timer in \(.applicationName)",
        "\(.applicationName) rest timer",
      ],
      shortTitle: "Rest timer",
      systemImageName: "timer"
    )
  }
}
