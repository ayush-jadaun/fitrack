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
  }
}
