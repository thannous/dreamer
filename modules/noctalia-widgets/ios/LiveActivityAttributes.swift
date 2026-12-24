import ActivityKit

// Keep the type name and wire format of timers started before the SwiftUI migration.
// The app and its extension compile this same declaration in their own targets.
struct LiveActivityAttributes: ActivityAttributes {
  var url: String?
  var props: String?

  struct ContentState: Codable, Hashable {
    var name: String
    var props: String?
  }

  init(url: String? = nil) {
    self.url = url
  }
}
