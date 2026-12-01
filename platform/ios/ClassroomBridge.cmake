# Included after Cocos Creator creates its iOS application target.
if(NOT TARGET "${EXECUTABLE_NAME}")
    message(FATAL_ERROR "Expected the iOS application target from Cocos Creator 3.8")
endif()

set(classroom_bridge "${CMAKE_CURRENT_LIST_DIR}/ClassroomIOSBridge.mm")
set_property(TARGET "${EXECUTABLE_NAME}" APPEND PROPERTY SOURCES "${classroom_bridge}")
set_property(SOURCE "${classroom_bridge}" APPEND_STRING PROPERTY COMPILE_FLAGS " -fobjc-arc")

foreach(framework Foundation UIKit AVFoundation CoreGraphics)
    find_library(classroom_${framework} NAMES ${framework})
    if(NOT classroom_${framework})
        message(FATAL_ERROR "Could not find ${framework} in the selected Apple SDK")
    endif()
    set_property(TARGET "${EXECUTABLE_NAME}" APPEND PROPERTY LINK_LIBRARIES "${classroom_${framework}}")
endforeach()
# Core Haptics was introduced in iOS 13. Older OS versions use the UIKit fallback.
set_property(TARGET "${EXECUTABLE_NAME}" APPEND_STRING PROPERTY LINK_FLAGS " -weak_framework CoreHaptics")
