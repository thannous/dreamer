import ActivityKit
import SwiftUI
import WidgetKit

struct SleepTimerProps: Decodable {
  let sound: String
  let caption: String
  let from: Double
  let to: Double
  let paused: Bool

  // The app sends Unix milliseconds. Clamp a reversed interval before constructing a range.
  var interval: ClosedRange<Date> {
    Date(timeIntervalSince1970: from / 1000)...Date(timeIntervalSince1970: max(from, to) / 1000)
  }

  // A system timer continues ticking in a paused Live Activity. Freeze the rounded-up value.
  var held: String {
    let seconds = Int(exactly: max(0, (to - from) / 1000).rounded(.up)) ?? 0
    return String(format: "%ld:%02ld", seconds / 60, seconds % 60)
  }
}

private extension ActivityViewContext where Attributes == LiveActivityAttributes {
  var timer: SleepTimerProps? {
    guard state.name == "SleepTimer", let json = state.props ?? attributes.props else { return nil }
    return try? JSONDecoder().decode(SleepTimerProps.self, from: Data(json.utf8))
  }

  var link: URL? { attributes.url.flatMap(URL.init(string:)) }
}

private let ink = Color(red: 255/255, green: 249/255, blue: 239/255)
private let muted = Color(red: 183/255, green: 174/255, blue: 201/255)

private struct TimerMoon: View {
  @Environment(\.isLuminanceReduced) private var reduced
  let size: CGFloat

  var body: some View {
    Image(systemName: "moon.zzz.fill")
      .font(.system(size: size, weight: .semibold))
      .foregroundStyle(reduced ? muted : Color(red: 234/255, green: 212/255, blue: 180/255))
  }
}

private struct Countdown: View {
  let timer: SleepTimerProps
  let size: CGFloat

  var body: some View {
    let text = timer.paused ? Text(verbatim: timer.held) : Text(timerInterval: timer.interval, countsDown: true)
    text.font(.system(size: size, weight: .semibold))
      .monospacedDigit()
      .foregroundStyle(ink)
      .multilineTextAlignment(.trailing)
  }
}

struct SleepTimerBanner: View {
  let timer: SleepTimerProps
  let stale: Bool

  var body: some View {
    HStack(spacing: 12) {
      TimerMoon(size: 24).accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 2) {
        Text(timer.sound)
          .font(.system(size: 16, weight: .semibold))
          .foregroundStyle(stale ? muted : ink)
        if !stale {
          Text(timer.caption).font(.system(size: 13)).foregroundStyle(muted)
        }
      }
      .lineLimit(1)
      Spacer()
      if !stale {
        Countdown(timer: timer, size: 28).frame(width: 96)
      }
    }
    .padding(16)
    .activityBackgroundTint(Color(red: 3/255, green: 4/255, blue: 13/255))
  }
}

struct SleepTimerActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: LiveActivityAttributes.self) { context in
      if let timer = context.timer {
        SleepTimerBanner(timer: timer, stale: context.isStale).widgetURL(context.link)
      }
    } dynamicIsland: { context in
      let timer = context.timer
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          HStack(spacing: 8) {
            TimerMoon(size: 20).accessibilityHidden(true)
            Text(timer?.sound ?? "")
              .font(.system(size: 15, weight: .semibold))
              .foregroundStyle(ink)
              .lineLimit(1)
          }
          .padding(.leading, 4)
        }
        DynamicIslandExpandedRegion(.trailing) {
          if let timer, !context.isStale {
            Countdown(timer: timer, size: 22).frame(width: 80)
          } else {
            Text("").frame(width: 80)
          }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if let timer, !context.isStale {
            Text(timer.caption).font(.system(size: 13)).foregroundStyle(muted).lineLimit(1)
          }
        }
      } compactLeading: {
        TimerMoon(size: 15).accessibilityLabel(timer?.sound ?? "")
      } compactTrailing: {
        if let timer, !context.isStale {
          Countdown(timer: timer, size: 15).frame(width: 46)
        } else {
          Text("").frame(width: 46)
        }
      } minimal: {
        TimerMoon(size: 14).accessibilityLabel(timer?.sound ?? "")
      }
      .widgetURL(context.link)
    }
    .supportSmallTimerBanner()
  }
}

private extension WidgetConfiguration {
  func supportSmallTimerBanner() -> some WidgetConfiguration {
    if #available(iOSApplicationExtension 18.0, iOS 18.0, *) {
      return supplementalActivityFamilies([.small, .medium])
    }
    return self
  }
}
