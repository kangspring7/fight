#!/bin/bash
# Run on macOS with Apple Command Line Tools. All output goes to a temporary directory.
set -euo pipefail
game_root="$(cd "$(dirname "$0")/../.." && pwd)"
test_dir="$(mktemp -d "${TMPDIR:-/tmp}/classroom-ios.XXXXXX")"
trap 'rm -rf "$test_dir"' EXIT
mac_sdk="$(xcrun --sdk macosx --show-sdk-path)"
catalyst_frameworks="$mac_sdk/System/iOSSupport/System/Library/Frameworks"
target="$(uname -m)-apple-ios15.0-macabi"
xcrun clang++ -target "$target" -isysroot "$mac_sdk" -iframework "$catalyst_frameworks" -Wl,-F,"$catalyst_frameworks" \
    -L"$mac_sdk/System/iOSSupport/usr/lib" -fobjc-arc -std=c++17 -Wall -Wextra -Werror \
    -framework Foundation -framework CoreGraphics -framework UIKit -framework AVFoundation -framework CoreHaptics \
    "$game_root/platform/ios/ClassroomIOSBridge.mm" "$game_root/tests/ios/BridgeCheck.mm" \
    -o "$test_dir/check"
printf '[PASS] Full ARC bridge compiled and linked for %s\n' "$target"
"$test_dir/check" "$game_root/client/assets/resources/audio"
for sdk_name in iphoneos iphonesimulator; do
    if sdk_path="$(xcrun --sdk "$sdk_name" --show-sdk-path 2>/dev/null)"; then
        ios_target="arm64-apple-ios13.0"
        if [[ "$sdk_name" == iphonesimulator ]]; then ios_target="$(uname -m)-apple-ios13.0-simulator"; fi
        xcrun clang++ -target "$ios_target" -isysroot "$sdk_path" -fobjc-arc -std=c++17 \
            -Wall -Wextra -Werror -c "$game_root/platform/ios/ClassroomIOSBridge.mm" -o "$test_dir/$sdk_name.o"
        printf '[PASS] Full bridge compiled for %s against %s\n' "$ios_target" "$sdk_name"
    else
        printf '[SKIP] %s SDK unavailable\n' "$sdk_name"
    fi
done
