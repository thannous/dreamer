module DreamerMarkdownEditor
  # Dreamer renders Markdown. Metro omits the editor and ESLint guards its import.
  # Fabric's component provider skips classes absent from the current target.
  def self.configure(installer)
    installer.pods_project.targets.each do |target|
      next unless target.name == 'ReactNativeEnrichedMarkdown'

      sources = target.source_build_phase.files_references.compact.map { |ref| ref.real_path.to_s }
      editor, reader = sources.partition do |path|
        path.match?(%r{/react-native-enriched-markdown/ios/input/.*\.mm?\z})
      end
      names = editor.map { |path| File.basename(path) }.sort
      next unless names.include?('EnrichedMarkdownTextInput.mm')

      # Xcode matches these exclusions by filename throughout the pod. Leave
      # the pod intact if a future version shares a filename with the reader.
      next unless (names & reader.map { |path| File.basename(path) }).empty?

      target.build_configurations.each do |configuration|
        next unless configuration.type == :release

        settings = configuration.build_settings
        existing = settings.fetch('EXCLUDED_SOURCE_FILE_NAMES', '$(inherited)')
        settings['EXCLUDED_SOURCE_FILE_NAMES'] = Array(existing) | names
      end
    end
  end
end
