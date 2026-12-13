import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// Live Activities (lock screen + Dynamic Island) for the gym rest timer, an active run and the next class.
// The app starts / updates / ends them through modules/kaizen-bridge; timers are Text(timerInterval:) so the system
// animates them without any updates from the app.

typealias KLiveContext = ActivityViewContext<KaizenActivityAttributes>

func kTint(_ context: KLiveContext) -> Color {
  kColor(context.attributes.tint) ?? kAccent
}

struct KLiveTimer: View {
  let context: KLiveContext

  var body: some View {
    let s = context.state
    if context.isStale && s.countsDown {
      Text(context.attributes.kind == "class" ? "Now" : "Go")
    } else {
      Text(timerInterval: s.start...max(s.start, s.end), pauseTime: s.pausedAt, countsDown: s.countsDown, showsHours: true)
        .monospacedDigit()
        .multilineTextAlignment(.trailing)
    }
  }
}

/// The one action that makes sense: skipping a rest (iOS 17+, runs SkipRestIntent in the app's process).
struct KLiveAction: View {
  let context: KLiveContext

  var body: some View {
    if context.attributes.kind == "rest" && !context.isStale {
      if #available(iOS 17.0, *) {
        Button(intent: SkipRestIntent()) {
          Label("Skip", systemImage: "forward.end.fill")
            .font(.system(size: 13, weight: .semibold))
            .foregroundColor(kTint(context))
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(Capsule().fill(kTint(context).opacity(0.2)))
        }
        .buttonStyle(.plain)
      }
    }
  }
}

struct KLiveBanner: View {
  let context: KLiveContext

  var body: some View {
    let tint = kTint(context)
    HStack(spacing: 12) {
      Image(systemName: context.attributes.icon)
        .font(.system(size: 20, weight: .semibold))
        .foregroundColor(tint)
        .frame(width: 44, height: 44)
        .background(Circle().fill(tint.opacity(0.18)))
      VStack(alignment: .leading, spacing: 3) {
        Text(context.state.title)
          .font(.system(size: 16, weight: .semibold))
          .foregroundColor(Color.white)
          .lineLimit(1)
        if let sub = context.state.subtitle {
          Text(sub)
            .font(.system(size: 13))
            .foregroundColor(kMuted)
            .lineLimit(1)
        }
        KLiveAction(context: context)
      }
      Spacer(minLength: 8)
      KLiveTimer(context: context)
        .font(.system(size: 38, weight: .semibold, design: .rounded))
        .foregroundColor(tint)
        .lineLimit(1)
        .frame(maxWidth: 150, alignment: .trailing)
    }
    .padding(16)
  }
}

struct KaizenLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: KaizenActivityAttributes.self) { context in
      KLiveBanner(context: context)
        .activityBackgroundTint(kBackground)
        .activitySystemActionForegroundColor(kTint(context))
    } dynamicIsland: { context in
      let tint = kTint(context)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Label {
            Text(context.state.title).lineLimit(1)
          } icon: {
            Image(systemName: context.attributes.icon).foregroundColor(tint)
          }
          .font(.system(size: 15, weight: .semibold))
          .padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) {
          KLiveTimer(context: context)
            .font(.system(size: 32, weight: .semibold, design: .rounded))
            .foregroundColor(tint)
            .lineLimit(1)
            .frame(maxWidth: 130, alignment: .trailing)
            .padding(.trailing, 6)
        }
        DynamicIslandExpandedRegion(.bottom) {
          HStack {
            if let sub = context.state.subtitle {
              Text(sub)
                .font(.system(size: 13))
                .foregroundColor(kMuted)
                .lineLimit(1)
            }
            Spacer(minLength: 8)
            KLiveAction(context: context)
          }
          .padding(.horizontal, 6)
        }
      } compactLeading: {
        Image(systemName: context.attributes.icon)
          .foregroundColor(tint)
      } compactTrailing: {
        KLiveTimer(context: context)
          .font(.system(size: 14, weight: .semibold))
          .foregroundColor(tint)
          .frame(width: 50, alignment: .trailing)
      } minimal: {
        Image(systemName: context.attributes.icon)
          .foregroundColor(tint)
      }
      .keylineTint(tint)
    }
  }
}
