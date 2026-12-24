Pod::Spec.new do |s|
  s.name = 'NoctaliaWidgets'
  s.version = '1.0.0'
  s.summary = 'Publishes Noctalia widget timelines and the sleep timer to iOS.'
  s.author = 'Noctalia'
  s.homepage = 'https://dream.noctalia.app'
  s.license = { :type => 'Proprietary' }
  s.source = { :git => 'https://github.com/thannous/dreamer.git' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
