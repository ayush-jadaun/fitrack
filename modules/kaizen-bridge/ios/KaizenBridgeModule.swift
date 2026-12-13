import ActivityKit
import ExpoModulesCore
import WidgetKit

/// Shares widget data through the App Group and asks WidgetKit to redraw.
/// SideStore (free Apple ID) renames App Groups and lists the real ones under `ALTAppGroups` in Info.plist,
/// so the group is resolved at runtime instead of hard-coded.
public class KaizenBridgeModule: Module {
  static let defaultGroup = "group.com.ayushjadaun.kaizen"

  static func appGroup() -> String {
    if let groups = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String], let first = groups.first {
      return first
    }
    return defaultGroup
  }

  public func definition() -> ModuleDefinition {
    Name("KaizenBridge")

    Function("appGroup") { () -> String in
      return KaizenBridgeModule.appGroup()
    }

    Function("setWidgetData") { (key: String, json: String) -> Bool in
      guard let defaults = UserDefaults(suiteName: KaizenBridgeModule.appGroup()) else { return false }
      defaults.set(json, forKey: key)
      return true
    }

    Function("getWidgetData") { (key: String) -> String? in
      return UserDefaults(suiteName: KaizenBridgeModule.appGroup())?.string(forKey: key)
    }

    Function("reloadWidgets") { () -> Void in
      WidgetCenter.shared.reloadAllTimelines()
    }

    Function("reloadWidget") { (kind: String) -> Void in
      WidgetCenter.shared.reloadTimelines(ofKind: kind)
    }

    /// Widget / Siri taps queued in the App Group (targets/widget/_shared/KaizenShared.swift), handed over once.
    Function("drainActions") { () -> String? in
      guard let defaults = UserDefaults(suiteName: KaizenBridgeModule.appGroup()),
            let raw = defaults.string(forKey: "q.actions") else { return nil }
      defaults.removeObject(forKey: "q.actions")
      return raw
    }

    /// Starts a Live Activity of this kind, or updates the running one. false when Live Activities are off.
    Function("startActivity") { (kind: String, json: String) -> Bool in
      return KaizenLive.upsert(kind: kind, json: json)
    }

    Function("endActivity") { (kind: String) -> Void in
      KaizenLive.end(kind: kind)
    }
  }
}

// Keep identical to targets/widget/_shared/KaizenShared.swift: ActivityKit matches the app's and the widget
// extension's attribute types by name and Codable shape.
struct KaizenActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var title: String
    var subtitle: String?
    var start: Date
    var end: Date
    var countsDown: Bool
    var pausedAt: Date?
  }

  var kind: String
  var tint: String
  var icon: String
}

/// JSON from JS (src/services/live.ts); times in epoch ms.
private struct LivePayload: Decodable {
  let title: String
  let subtitle: String?
  let start: Double
  let end: Double
  let countsDown: Bool
  let pausedAt: Double?
  let tint: String?
  let icon: String?
}

enum KaizenLive {
  static func running(_ kind: String) -> [Activity<KaizenActivityAttributes>] {
    Activity<KaizenActivityAttributes>.activities.filter {
      $0.attributes.kind == kind && ($0.activityState == .active || $0.activityState == .stale)
    }
  }

  static func upsert(kind: String, json: String) -> Bool {
    guard let p = try? JSONDecoder().decode(LivePayload.self, from: Data(json.utf8)) else { return false }
    let start = Date(timeIntervalSince1970: p.start / 1000)
    let end = Date(timeIntervalSince1970: max(p.start, p.end) / 1000)
    let state = KaizenActivityAttributes.ContentState(
      title: p.title,
      subtitle: p.subtitle,
      start: start,
      end: end,
      countsDown: p.countsDown,
      pausedAt: p.pausedAt.map { Date(timeIntervalSince1970: $0 / 1000) }
    )
    let content = ActivityContent(state: state, staleDate: p.countsDown ? end : nil)
    if let current = running(kind).first {
      Task { await current.update(content) }
      return true
    }
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return false }
    let attributes = KaizenActivityAttributes(kind: kind, tint: p.tint ?? "#C6F432", icon: p.icon ?? "bolt.fill")
    do {
      _ = try Activity<KaizenActivityAttributes>.request(attributes: attributes, content: content, pushType: nil)
      return true
    } catch {
      return false
    }
  }

  static func end(kind: String) {
    for activity in running(kind) {
      Task { await activity.end(nil, dismissalPolicy: .immediate) }
    }
  }
}
