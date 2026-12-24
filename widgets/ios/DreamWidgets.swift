import SwiftUI
import WidgetKit

// Keep the installed widgets' kinds, shared timelines and image directory across upgrades.
private enum DreamWidgetKind: String {
  case capture = "DreamCapture"
  case last = "LastDream"
}

private let group = Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
private let scheme = Bundle.main.object(forInfoDictionaryKey: "NoctaliaScheme") as? String ?? "noctalia"

private func widgetLink(_ value: String?) -> URL? {
  if let value, let url = URL(string: value), url.scheme == scheme { return url }
  return URL(string: "\(scheme)://recording")
}

private struct DreamEntry: TimelineEntry {
  let date: Date
  let props: [String: String]

  // The shared container's UUID can change. Only read the painting by name in our group.
  var painting: UIImage? {
    guard let group, let value = props["image"], let url = URL(string: value), url.isFileURL,
          url.lastPathComponent.hasPrefix("last-dream-"), url.pathExtension == "jpg",
          let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return nil }
    let directory = root.resolvingSymlinksInPath().appendingPathComponent("ExpoWidgets", isDirectory: true)
    let file = directory.appendingPathComponent(url.lastPathComponent).resolvingSymlinksInPath()
    guard file.deletingLastPathComponent().path == directory.path else { return nil }
    return UIImage(contentsOfFile: file.path)
  }
}

private struct DreamProvider: TimelineProvider {
  let kind: DreamWidgetKind

  func placeholder(in context: Context) -> DreamEntry {
    DreamEntry(date: .now, props: [:])
  }

  // The app schedules each anniversary at local midnight and restores the latest
  // painting the following day. Keep the current entry and all future transitions.
  private func entries() -> [DreamEntry] {
    guard let group, let defaults = UserDefaults(suiteName: group),
          let timeline = defaults.array(forKey: "__expo_widgets_\(kind.rawValue)_timeline")
    else { return [] }
    let now = Date.now
    let entries = timeline.compactMap { item -> DreamEntry? in
      guard let item = item as? [String: Any], let timestamp = item["timestamp"] as? NSNumber,
            let props = item["props"] as? [String: String] else { return nil }
      return DreamEntry(date: Date(timeIntervalSince1970: timestamp.doubleValue / 1000), props: props)
    }
    let current = entries.lastIndex { $0.date <= now } ?? entries.startIndex
    return Array(entries[current...])
  }

  func getSnapshot(in context: Context, completion: @escaping @Sendable (DreamEntry) -> Void) {
    completion(entries().first ?? placeholder(in: context))
  }

  func getTimeline(in context: Context, completion: @escaping @Sendable (Timeline<DreamEntry>) -> Void) {
    let timeline = entries()
    completion(Timeline(entries: timeline.isEmpty ? [placeholder(in: context)] : timeline, policy: .atEnd))
  }
}

struct DreamCapture: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: DreamWidgetKind.capture.rawValue, provider: DreamProvider(kind: .capture)) {
      DreamWidgetView(kind: .capture, entry: $0)
    }
    .configurationDisplayName("Tell my dream")
    .description("Opens the capture screen in one tap, from the Lock Screen or the Home Screen.")
    .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .systemSmall])
  }
}

struct LastDream: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: DreamWidgetKind.last.rawValue, provider: DreamProvider(kind: .last)) {
      DreamWidgetView(kind: .last, entry: $0)
    }
    .configurationDisplayName("Last painted dream")
    .description("Your latest dream's painting. Tap it to reopen the dream.")
    .supportedFamilies([.systemSmall, .systemMedium])
    .contentMarginsDisabled()
  }
}

private struct DreamWidgetView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var mode
  let kind: DreamWidgetKind
  let entry: DreamEntry

  var body: some View {
    switch kind {
    case .capture:
      DreamCaptureView(props: entry.props, family: family)
    case .last:
      LastDreamView(props: entry.props, family: family, accented: mode == .accented, image: entry.painting)
    }
  }
}

private struct DreamPalette {
  let dark: Bool

  private func color(_ rgb: Int) -> Color {
    Color(red: Double(rgb >> 16) / 255, green: Double(rgb >> 8 & 255) / 255, blue: Double(rgb & 255) / 255)
  }

  var top: Color { color(dark ? 0x14131A : 0xF5EADB) }
  var ground: Color { color(dark ? 0x03040D : 0xF0E4D4) }
  var title: Color { color(dark ? 0xFFF9EF : 0x382D35) }
  var accent: Color { color(dark ? 0xEAD4B4 : 0x7C4C2B) }
  var muted: Color { color(dark ? 0xB7AEC9 : 0x64514F) }
  var veil: Color { dark ? ground.opacity(0.86) : top.opacity(0.92) }
}

private extension View {
  @ViewBuilder func dreamBackground(_ style: some ShapeStyle) -> some View {
    if #available(iOS 17, *) {
      containerBackground(style, for: .widget)
    } else {
      background(style)
    }
  }
}

struct DreamCaptureView: View {
  @Environment(\.colorScheme) private var colorScheme
  let props: [String: String]
  let family: WidgetFamily

  var body: some View {
    let label = props["label"] ?? String(localized: "Tell my dream")
    let palette = DreamPalette(dark: colorScheme == .dark)
    let moon = Image(systemName: "moon.stars.fill")
    Group {
      switch family {
      case .accessoryCircular:
        ZStack {
          AccessoryWidgetBackground()
          moon.font(.system(size: 22, weight: .semibold))
        }
        .dreamBackground(Color.clear)
      case .accessoryInline:
        Text(label).dreamBackground(Color.clear)
      case .accessoryRectangular:
        VStack(alignment: .leading, spacing: 2) {
          moon
          Text(label).lineLimit(2)
        }
        .font(.system(size: 15, weight: .semibold))
        .frame(maxWidth: .infinity, alignment: .leading)
        .dreamBackground(Color.clear)
      default:
        VStack(alignment: .leading, spacing: 6) {
          moon.font(.system(size: 26, weight: .semibold)).foregroundStyle(palette.accent)
          Text(label)
            .font(.system(size: 19, weight: .semibold, design: .serif))
            .foregroundStyle(palette.title)
            .lineLimit(3)
          Text(verbatim: "Noctalia").font(.system(size: 12, weight: .medium)).foregroundStyle(palette.muted)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
        .padding(4)
        .dreamBackground(LinearGradient(colors: [palette.top, palette.ground], startPoint: .top, endPoint: .bottom))
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
    .widgetURL(widgetLink(props["url"]))
  }
}

struct LastDreamView: View {
  @Environment(\.colorScheme) private var colorScheme
  @Environment(\.displayScale) private var displayScale
  let props: [String: String]
  let family: WidgetFamily
  let accented: Bool
  let image: UIImage?

  private var medium: Bool { family == .systemMedium }
  private var palette: DreamPalette { DreamPalette(dark: colorScheme == .dark) }

  var body: some View {
    if let image, let title = props["title"], !title.isEmpty {
      painting(image, title: title)
        .privacySensitive()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([props["eyebrow"], title, props["date"]].compactMap { $0 }.joined(separator: ", "))
        .widgetURL(widgetLink(props["url"]))
    } else {
      VStack(alignment: .leading, spacing: 8) {
        Image(systemName: "moon.stars.fill")
          .font(.system(size: 24, weight: .semibold))
          .foregroundStyle(palette.accent)
          .accessibilityHidden(true)
        Text(props["empty"] ?? String(localized: "Your next painted dream will appear here."))
          .font(.system(size: 15, weight: .medium, design: .serif))
          .foregroundStyle(palette.title)
          .lineLimit(4)
      }
      .padding(16)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .dreamBackground(palette.ground)
      .widgetURL(widgetLink(nil))
    }
  }

  private func caption(_ title: String) -> some View {
    let date = medium ? props["date"] : props["shortDate"] ?? props["date"]
    return VStack(alignment: .leading, spacing: 2) {
      if let above = props["eyebrow"] ?? date {
        Text(above).font(.system(size: 11, weight: .medium)).lineLimit(medium ? 1 : 2)
      }
      Text(title).font(.system(size: medium ? 18 : 15, weight: .semibold, design: .serif)).lineLimit(2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func painting(_ image: UIImage, title: String) -> some View {
    if accented {
      // On tinted and clear home screens keep the painting in colour and the text on glass.
      let stack = medium ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 8))
      stack {
        artwork(image)
          .frame(width: medium ? 86 : nil, height: medium ? 94 : 52)
          .clipShape(RoundedRectangle(cornerRadius: 8))
        caption(title)
      }
      .padding(10)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .dreamBackground(Color.clear)
    } else {
      ZStack(alignment: .bottomLeading) {
        artwork(image)
        LinearGradient(colors: [.clear, palette.veil], startPoint: UnitPoint(x: 0.5, y: 0.35), endPoint: .bottom)
        caption(title).foregroundStyle(palette.title).padding(.horizontal, 14).padding(.bottom, 12)
      }
      .dreamBackground(palette.ground)
    }
  }

  // WidgetKit checks the pixels in the archived image, even outside a SwiftUI
  // clip. A 720 × 1601 portrait exceeded the small widget's limit. Render only
  // the visible centre at screen resolution, without upscaling the source.
  private func cropped(_ image: UIImage, to size: CGSize) -> UIImage {
    let fill = max(size.width / image.size.width, size.height / image.size.height)
    let format = UIGraphicsImageRendererFormat()
    format.scale = min(displayScale, image.scale / fill)
    let width = image.size.width * fill
    let height = image.size.height * fill
    let rect = CGRect(x: (size.width - width) / 2, y: (size.height - height) / 2, width: width, height: height)
    return UIGraphicsImageRenderer(size: size, format: format).image { _ in
      image.draw(in: rect)
    }
  }

  private func artwork(_ image: UIImage) -> some View {
    GeometryReader { bounds in
      if bounds.size.width > 0, bounds.size.height > 0 {
        let painting = Image(uiImage: cropped(image, to: bounds.size)).resizable()
        if #available(iOS 18, *), accented {
          painting.widgetAccentedRenderingMode(.fullColor)
        } else {
          painting
        }
      }
    }
  }
}
