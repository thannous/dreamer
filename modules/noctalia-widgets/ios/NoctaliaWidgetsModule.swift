import ActivityKit
import ExpoModulesCore
import Foundation
import WidgetKit

// Keep the existing App Group, file names and timeline format across app updates.
private struct WidgetEntry: Record {
  @Field var timestamp: Int
  @Field var props: [String: String] = [:]
}

public final class NoctaliaWidgetsModule: Module {
  private let group = Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
  private let timer = SleepTimer()

  public func definition() -> ModuleDefinition {
    Name("NoctaliaWidgets")

    Constant("directory") { [group] () -> String? in
      guard let group,
            let container = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
      else { return nil }
      let directory = container.appendingPathComponent("ExpoWidgets", isDirectory: true)
      do {
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        return directory.absoluteString
      } catch {
        return nil
      }
    }

    Function("updateTimeline") { [group] (kind: String, entries: [WidgetEntry]) in
      guard kind == "DreamCapture" || kind == "LastDream",
            let group, let defaults = UserDefaults(suiteName: group) else { return }
      defaults.set(entries.map { $0.toDictionary() }, forKey: "__expo_widgets_\(kind)_timeline")
      WidgetCenter.shared.reloadTimelines(ofKind: kind)
    }

    AsyncFunction("showSleepTimer") { [timer] (props: String, url: String, staleDate: Date) async throws in
      try await timer.show(props: props, url: url, staleDate: staleDate)
    }

    AsyncFunction("endSleepTimer") { [timer] () async in
      await timer.end()
    }
  }
}

private actor SleepTimer {
  private let name = "SleepTimer"
  private var current: Activity<LiveActivityAttributes>?

  func show(props: String, url: String, staleDate: Date) async throws {
    let state = LiveActivityAttributes.ContentState(name: name, props: props)
    let content = ActivityContent(state: state, staleDate: staleDate, relevanceScore: 0)
    if let current {
      await current.update(content)
    } else if ActivityAuthorizationInfo().areActivitiesEnabled {
      current = try Activity.request(attributes: LiveActivityAttributes(url: url), content: content, pushType: nil)
    }
  }

  // The app may have exited while a sound was playing. End those timers at launch too.
  func end() async {
    let own = current
    current = nil
    let leftovers = Activity<LiveActivityAttributes>.activities.filter {
      $0.content.state.name == name && $0.id != own?.id
    }
    await own?.end(nil, dismissalPolicy: .immediate)
    for timer in leftovers {
      await timer.end(nil, dismissalPolicy: .immediate)
    }
  }
}
