import SwiftUI
import WidgetKit

// Payload written by the app (modules/kaizen-bridge/index.ts): { title, updatedAt, items: [{ label, value, sub?, progress?, tone?, url? }] }
struct KItem: Decodable {
  let label: String
  let value: String
  let sub: String?
  let progress: Double?
  let tone: String?
  let url: String?
}

struct KPayload: Decodable {
  let title: String
  let updatedAt: Double
  let items: [KItem]
}

enum KStore {
  static let defaultGroup = "group.com.ayushjadaun.kaizen"

  /// SideStore renames App Groups for free Apple IDs and lists the real ones under ALTAppGroups.
  static func group() -> String {
    if let groups = Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String], let first = groups.first {
      return first
    }
    // The extension lives in Kaizen.app/PlugIns/<widget>.appex: also check the host app's Info.plist.
    let appURL = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
    if let app = Bundle(url: appURL),
       let groups = app.object(forInfoDictionaryKey: "ALTAppGroups") as? [String],
       let first = groups.first {
      return first
    }
    return defaultGroup
  }

  static func load(_ family: WidgetFamily) -> KPayload? {
    let key: String
    switch family {
    case .systemSmall: key = "w.small"
    case .systemLarge: key = "w.large"
    default: key = "w.medium"
    }
    guard let raw = UserDefaults(suiteName: group())?.string(forKey: key), let data = raw.data(using: .utf8) else {
      return nil
    }
    return try? JSONDecoder().decode(KPayload.self, from: data)
  }
}

struct KEntry: TimelineEntry {
  let date: Date
  let payload: KPayload?
}

struct KProvider: TimelineProvider {
  func placeholder(in context: Context) -> KEntry {
    KEntry(date: Date(), payload: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (KEntry) -> Void) {
    completion(KEntry(date: Date(), payload: KStore.load(context.family)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<KEntry>) -> Void) {
    let entry = KEntry(date: Date(), payload: KStore.load(context.family))
    completion(Timeline(entries: [entry], policy: .after(Date().addingTimeInterval(30 * 60))))
  }
}

extension Color {
  init(kHex: UInt) {
    self.init(
      red: Double((kHex >> 16) & 0xFF) / 255,
      green: Double((kHex >> 8) & 0xFF) / 255,
      blue: Double(kHex & 0xFF) / 255
    )
  }
}

let kBackground = Color(kHex: 0x0B0B0C)
let kMuted = Color(kHex: 0x9A9AA2)
let kTrack = Color(kHex: 0x26262B)
let kAccent = Color(kHex: 0xC6F432)

func kTone(_ tone: String?) -> Color {
  switch tone {
  case "good": return Color(kHex: 0x4ADE80)
  case "warn": return Color(kHex: 0xFACC15)
  case "bad": return Color(kHex: 0xFF5A5F)
  case "muted": return kMuted
  default: return kAccent
  }
}

struct KBar: View {
  let progress: Double
  let color: Color

  var body: some View {
    GeometryReader { geo in
      ZStack(alignment: .leading) {
        Capsule().fill(kTrack)
        Capsule().fill(color).frame(width: max(4, geo.size.width * min(max(progress, 0), 1)))
      }
    }
    .frame(height: 5)
  }
}

struct KCell: View {
  let item: KItem
  let big: Bool

  var body: some View {
    VStack(alignment: .leading, spacing: 3) {
      Text(item.label.uppercased())
        .font(.system(size: 10, weight: .semibold))
        .foregroundColor(kMuted)
        .lineLimit(1)
      Text(item.value)
        .font(.system(size: big ? 30 : 19, weight: .bold, design: .rounded))
        .foregroundColor(kTone(item.tone))
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      if let sub = item.sub {
        Text(sub)
          .font(.system(size: 11))
          .foregroundColor(kMuted)
          .lineLimit(big ? 2 : 1)
      }
      if let progress = item.progress {
        KBar(progress: progress, color: kTone(item.tone))
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct KView: View {
  @Environment(\.widgetFamily) var family
  let entry: KEntry

  var body: some View {
    let items = entry.payload?.items ?? []
    let title = entry.payload?.title ?? "Kaizen"
    Group {
      if items.isEmpty {
        VStack(alignment: .leading, spacing: 4) {
          Text("Kaizen").font(.headline).foregroundColor(kAccent)
          Text("Open the app to fill this widget.").font(.caption).foregroundColor(kMuted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      } else if family == .systemSmall {
        KCell(item: items[0], big: true)
          .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      } else if family == .systemMedium {
        VStack(alignment: .leading, spacing: 8) {
          Text(title).font(.system(size: 11, weight: .bold)).foregroundColor(kAccent)
          LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], alignment: .leading, spacing: 10) {
            ForEach(Array(items.prefix(4).enumerated()), id: \.offset) { pair in
              KCell(item: pair.element, big: false)
            }
          }
          Spacer(minLength: 0)
        }
      } else {
        VStack(alignment: .leading, spacing: 10) {
          Text(title).font(.system(size: 12, weight: .bold)).foregroundColor(kAccent)
          ForEach(Array(items.prefix(7).enumerated()), id: \.offset) { pair in
            KCell(item: pair.element, big: false)
          }
          Spacer(minLength: 0)
        }
      }
    }
    .widgetURL(URL(string: items.first?.url ?? "kaizen://"))
    .kaizenBackground()
  }
}

extension View {
  @ViewBuilder
  func kaizenBackground() -> some View {
    if #available(iOS 17.0, *) {
      self.containerBackground(kBackground, for: .widget)
    } else {
      self.padding().background(kBackground)
    }
  }
}

struct KaizenWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "KaizenWidget", provider: KProvider()) { entry in
      KView(entry: entry)
    }
    .configurationDisplayName("Kaizen")
    .description("Your day at a glance: classes, tasks, money and fitness.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}

@main
struct KaizenWidgets: WidgetBundle {
  var body: some Widget {
    KaizenWidget()
  }
}
