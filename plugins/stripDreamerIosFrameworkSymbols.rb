module DreamerIosFrameworkSymbols
  MARKER = '# Noctalia Dreamer Release framework symbols'
  SIGN = '  code_sign_if_enabled "${destination}/$(basename "$1")"'
  STRIP = <<~'SH'
    # Noctalia Dreamer Release framework symbols
    if [[ "$CONFIGURATION" == "Release" && "$1" == "${PODS_XCFRAMEWORKS_BUILD_DIR:-}/"*.framework ]]; then
      # Expo ships dSYMs for its precompiled frameworks. Preserve the symbol
      # tables for the React Native frameworks that ship without a companion.
      if [[ "${ACTION:-}" == "install" ]]; then
        case "$basename" in
          React | ReactNativeDependencies | hermesvm)
            local symbols="$DWARF_DSYM_FOLDER_PATH/$basename.framework.dSYM"
            if [[ ! -d "$symbols" ]]; then
              xcrun dsymutil --quiet "$binary" -o "$symbols"
            fi
            ;;
        esac
      fi
      # Match Xcode's STRIP_SWIFT_SYMBOLS. -T removes redundant Swift
      # names from the symbol table, preserving the dyld export trie.
      xcrun strip -S -x -T "$binary"
    fi
  SH

  def self.configure(installer)
    installer.aggregate_targets.each do |target|
      next unless target.user_targets.any? { |native| native.product_type == 'com.apple.product-type.application' }

      script = target.embed_frameworks_script_path
      next unless script.file?

      contents = script.read
      next if contents.include?(MARKER)
      unless contents.lines.count { |line| line.chomp == SIGN } == 1
        raise 'Unable to find the CocoaPods framework signing step for Dreamer.'
      end

      # CocoaPods signs the copied binary after stripping. Its linker input
      # and the vendor-supplied dSYMs stay available separately.
      script.write(contents.sub(SIGN) { STRIP.lines.map { |line| "  #{line}" }.join + SIGN })
    end
  end
end
