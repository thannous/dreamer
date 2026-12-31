require 'json'
require 'open3'

# Reads and writes the Xcode project only. dreamerMarkdownEditorExclusions.js
# decides what to exclude, so its tests need no Ruby.
module DreamerMarkdownEditor
  PLANNER = File.join(__dir__, 'dreamerMarkdownEditorExclusions.js')

  def self.configure(installer)
    installer.pods_project.targets.each do |target|
      # The planner checks the name too; this avoids reading every other pod.
      next unless target.name == 'ReactNativeEnrichedMarkdown'

      files = target.source_build_phase.files_references.compact.map { |ref| ref.real_path.to_s }
      configurations = target.build_configurations.to_a
      current = configurations.map do |configuration|
        { type: configuration.type, excluded: configuration.build_settings['EXCLUDED_SOURCE_FILE_NAMES'] }
      end

      plan = plan_exclusions({ target: target.name, files: files, configurations: current })
      configurations.zip(plan) do |configuration, excluded|
        configuration.build_settings['EXCLUDED_SOURCE_FILE_NAMES'] = excluded if excluded
      end
    end
  end

  def self.plan_exclusions(input)
    output, error, status = Open3.capture3('node', PLANNER, stdin_data: JSON.generate(input))
    raise "Unable to plan the Dreamer Markdown editor exclusions: #{error}" unless status.success?

    JSON.parse(output)
  end
  private_class_method :plan_exclusions
end
