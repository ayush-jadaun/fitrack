import AppIntents
import SwiftUI
import WidgetKit

// Interactive "Today" widget: tick habits and tasks, add water, straight from the home screen (buttons need iOS 17;
// on iOS 16 rows deep-link into the app). Taps run the intents in _shared/KaizenShared.swift, which update the
// payload optimistically and queue the change for the app.

let kWater = Color(kHex: 0x4FC3F7)

func kColor(_ hex: String) -> Color? {
  var s = hex
  if s.hasPrefix("#") { s.removeFirst() }
  guard s.count == 6, let v = UInt(s, radix: 16) else { return nil }
  return Color(kHex: v)
}

extension View {
  /// Shows the system's pending state on values a tap is about to change (iOS 17+).
  @ViewBuilder
  func kInvalidatable() -> some View {
    if #available(iOS 17.0, *) {
      self.invalidatableContent()
    } else {
      self
    }
  }
}

struct KTodayEntry: TimelineEntry {
  let date: Date
  let today: KToday?
}

struct KTodayProvider: TimelineProvider {
  func placeholder(in context: Context) -> KTodayEntry {
    KTodayEntry(date: Date(), today: nil)
  }

  func getSnapshot(in context: Context, completion: @escaping (KTodayEntry) -> Void) {
    completion(KTodayEntry(date: Date(), today: KToday.load()))
  }

  /// Two entries: now, and midnight (habits and water reset without the app). No polling: the app and the intents
  /// reload this kind when the data changes.
  func getTimeline(in context: Context, completion: @escaping (Timeline<KTodayEntry>) -> Void) {
    let now = Date()
    let cal = Calendar.current
    let midnight = cal.date(byAdding: .day, value: 1, to: cal.startOfDay(for: now)) ?? now.addingTimeInterval(86_400)
    let raw = KShared.read(KToday.self, "w.today")
    let entries = [
      KTodayEntry(date: now, today: raw?.on(now)),
      KTodayEntry(date: midnight, today: raw?.on(midnight)),
    ]
    completion(Timeline(entries: entries, policy: .atEnd))
  }
}

struct KCheck: View {
  let done: Bool
  let tint: Color

  var body: some View {
    Image(systemName: done ? "checkmark.circle.fill" : "circle")
      .font(.system(size: 17, weight: .regular))
      .foregroundColor(done ? tint : tint.opacity(0.85))
      .widgetAccentable()
      .kInvalidatable()
  }
}

/// One checklist row; the whole row is the tap target (Things / Reminders style).
struct KRowView: View {
  let row: KRow

  var body: some View {
    let label = HStack(spacing: 9) {
      KCheck(done: row.done, tint: row.c.flatMap(kColor) ?? kAccent)
      Text(row.t)
        .font(.system(size: 13, weight: .medium))
        .foregroundColor(row.done ? kMuted : Color.white)
        .strikethrough(row.done, color: kMuted)
        .lineLimit(1)
      Spacer(minLength: 4)
      if let sub = row.s {
        Text(sub)
          .font(.system(size: 11, weight: .medium))
          .foregroundColor(kMuted)
          .lineLimit(1)
      }
    }
    .frame(maxWidth: .infinity, minHeight: 24, alignment: .leading)
    .contentShape(Rectangle())

    if #available(iOS 17.0, *) {
      Button(intent: ToggleTodayIntent(id: row.id)) { label }
        .buttonStyle(.plain)
    } else {
      Link(destination: URL(string: row.k == "h" ? "kaizen://habits" : "kaizen://tasks/\(row.id)") ?? URL(string: "kaizen://")!) {
        label
      }
    }
  }
}

/// "+ 250 ml" (small widget) or the water chip in the checklist header.
struct KWaterButton: View {
  let water: KWater
  let compact: Bool

  var body: some View {
    let label = HStack(spacing: 4) {
      Image(systemName: compact ? "drop.fill" : "plus")
      if compact {
        Text("\(kLiters(water.ml))/\(kLiters(water.goal)) L").kInvalidatable()
        Image(systemName: "plus")
      } else {
        Text("\(water.glass) ml")
      }
    }
    .font(.system(size: compact ? 11 : 13, weight: .semibold))
    .foregroundColor(kWater)
    .padding(.horizontal, compact ? 8 : 0)
    .frame(maxWidth: compact ? nil : CGFloat.infinity, minHeight: compact ? 22 : 32)
    .background(Capsule().fill(kWater.opacity(0.18)))
    .widgetAccentable()

    if #available(iOS 17.0, *) {
      Button(intent: AddWaterIntent()) { label }
        .buttonStyle(.plain)
    } else {
      label
    }
  }
}

struct KWaterTile: View {
  let water: KWater

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Label("WATER", systemImage: "drop.fill")
        .font(.system(size: 10, weight: .semibold))
        .foregroundColor(kWater)
        .widgetAccentable()
      HStack(alignment: .firstTextBaseline, spacing: 3) {
        Text(kLiters(water.ml))
          .font(.system(size: 30, weight: .bold, design: .rounded))
          .foregroundColor(Color.white)
          .kInvalidatable()
        Text("/ \(kLiters(water.goal)) L")
          .font(.system(size: 12, weight: .medium))
          .foregroundColor(kMuted)
      }
      KBar(progress: Double(water.ml) / Double(max(water.goal, 1)), color: kWater)
        .widgetAccentable()
      Spacer(minLength: 0)
      KWaterButton(water: water, compact: false)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct KChecklist: View {
  let today: KToday
  let limit: Int

  var body: some View {
    let total = today.rows.count + (today.more ?? 0)
    let shown = Array(today.rows.prefix(total > limit ? limit - 1 : limit))
    VStack(alignment: .leading, spacing: 2) {
      HStack {
        Text("Today")
          .font(.system(size: 13, weight: .bold))
          .foregroundColor(kAccent)
          .widgetAccentable()
        Spacer(minLength: 4)
        if let water = today.water {
          KWaterButton(water: water, compact: true)
        }
      }
      .padding(.bottom, 4)
      if shown.isEmpty {
        Text("All clear for today.")
          .font(.system(size: 13, weight: .medium))
          .foregroundColor(kMuted)
      }
      ForEach(shown) { row in
        KRowView(row: row)
      }
      Spacer(minLength: 0)
      if total > shown.count {
        Text("+\(total - shown.count) more")
          .font(.system(size: 11, weight: .medium))
          .foregroundColor(kMuted)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

struct KTodayView: View {
  @Environment(\.widgetFamily) var family
  let entry: KTodayEntry

  var body: some View {
    Group {
      if let today = entry.today {
        if family == .systemSmall {
          KWaterTile(water: today.water ?? KWater(ml: 0, goal: 3000, glass: 250))
        } else {
          KChecklist(today: today, limit: family == .systemLarge ? 11 : 4)
        }
      } else {
        VStack(alignment: .leading, spacing: 4) {
          Text("Kaizen").font(.headline).foregroundColor(kAccent).widgetAccentable()
          Text("Open the app to fill this widget.").font(.caption).foregroundColor(kMuted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      }
    }
    .widgetURL(URL(string: family == .systemSmall ? "kaizen://nutrition" : "kaizen://"))
    .kaizenBackground()
  }
}

struct KaizenTodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: KShared.todayKind, provider: KTodayProvider()) { entry in
      KTodayView(entry: entry)
    }
    .configurationDisplayName("Today checklist")
    .description("Tick off habits and tasks and log water without opening Kaizen.")
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
  }
}
