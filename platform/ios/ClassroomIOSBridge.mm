#import <AVFoundation/AVFoundation.h>
#import <CoreHaptics/CoreHaptics.h>
#import <Foundation/Foundation.h>
#import <UIKit/UIKit.h>

#include "ClassroomFeedback.hpp"

@interface ClassroomIOSBridge : NSObject
+ (void)vibrate:(NSNumber *)milliseconds;
+ (void)tone:(NSString *)name;
+ (void)shareText:(NSString *)text;
@end

namespace {
dispatch_queue_t audioQueue() {
    static dispatch_queue_t queue;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ queue = dispatch_queue_create("game.classroom.audio", DISPATCH_QUEUE_SERIAL); });
    return queue;
}

dispatch_queue_t hapticsQueue() {
    static dispatch_queue_t queue;
    static dispatch_once_t once;
    dispatch_once(&once, ^{ queue = dispatch_queue_create("game.classroom.haptics", DISPATCH_QUEUE_SERIAL); });
    return queue;
}

// All Core Haptics operations run on hapticsQueue, independently from PCM generation.
bool playHaptic(classroom::Pulse pulse) API_AVAILABLE(ios(13.0), macCatalyst(13.0)) {
    if (!CHHapticEngine.capabilitiesForHardware.supportsHaptics) return false;
    static CHHapticEngine *engine;
    NSError *error = nil;
    if (!engine) {
        engine = [[CHHapticEngine alloc] initAndReturnError:&error];
        engine.playsHapticsOnly = YES;
        engine.autoShutdownEnabled = YES;
    }
    if (!engine || ![engine startAndReturnError:&error]) {
        engine = nil;
        return false;
    }
    CHHapticEventParameter *strength = [[CHHapticEventParameter alloc]
        initWithParameterID:CHHapticEventParameterIDHapticIntensity value:pulse.intensity];
    CHHapticEventParameter *texture = [[CHHapticEventParameter alloc]
        initWithParameterID:CHHapticEventParameterIDHapticSharpness value:pulse.sharpness];
    CHHapticEvent *event = [[CHHapticEvent alloc] initWithEventType:CHHapticEventTypeHapticContinuous
        parameters:@[strength, texture] relativeTime:0 duration:pulse.seconds];
    CHHapticPattern *pattern = [[CHHapticPattern alloc] initWithEvents:@[event] parameters:@[] error:&error];
    if (!pattern) return false;
    id<CHHapticPatternPlayer> player = [engine createPlayerWithPattern:pattern error:&error];
    if (!player || ![player startAtTime:CHHapticTimeImmediate error:&error]) return false;
    // End the player's lifetime after its scheduled waveform, even across system interruptions.
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((pulse.seconds + 0.1) * NSEC_PER_SEC)),
                   hapticsQueue(), ^{ (void)[player stopAtTime:CHHapticTimeImmediate error:nil]; });
    return true;
}

UIWindow *frontWindow() {
    UIApplication *application = UIApplication.sharedApplication;
    if (@available(iOS 13.0, *)) {
        for (UIScene *scene in application.connectedScenes) {
            if (scene.activationState != UISceneActivationStateForegroundActive ||
                ![scene isKindOfClass:UIWindowScene.class]) continue;
            for (UIWindow *window in ((UIWindowScene *)scene).windows) {
                if (window.isKeyWindow) return window;
            }
        }
    }
    // Older Creator delegates can manage a single app window without UIScene.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
    return application.keyWindow;
#pragma clang diagnostic pop
}
} // namespace

@implementation ClassroomIOSBridge
+ (void)vibrate:(NSNumber *)milliseconds {
    if (![milliseconds isKindOfClass:NSNumber.class]) return;
    const auto pulse = classroom::pulseForMilliseconds(milliseconds.intValue);
    if (pulse.seconds <= 0) return;
    dispatch_async(hapticsQueue(), ^{
        if (@available(iOS 13.0, *)) {
            if (playHaptic(pulse)) return;
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            UIImpactFeedbackGenerator *impact = [[UIImpactFeedbackGenerator alloc]
                initWithStyle:pulse.strong ? UIImpactFeedbackStyleHeavy : UIImpactFeedbackStyleMedium];
            [impact impactOccurred];
        });
    });
}

+ (void)tone:(NSString *)name {
    if (![name isKindOfClass:NSString.class]) return;
    const classroom::Voice *voice = classroom::findVoice(name.UTF8String);
    if (!voice) return;
    dispatch_async(audioQueue(), ^{
        const auto wav = classroom::renderWav(*voice);
        NSData *data = [NSData dataWithBytes:wav.data() length:wav.size()];
        AVAudioPlayer *player = [[AVAudioPlayer alloc] initWithData:data fileTypeHint:AVFileTypeWAVE error:nil];
        if (player && [player play]) {
            // Each voice owns a separate player. ARC releases it after the clip finishes,
            // including when an audio interruption prevents playback completion callbacks.
            dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((player.duration + 0.12) * NSEC_PER_SEC)),
                           audioQueue(), ^{ [player stop]; });
        }
    });
}

+ (void)shareText:(NSString *)text {
    if (![text isKindOfClass:NSString.class] || !text.length) return;
    NSString *message = [text copy];
    dispatch_async(dispatch_get_main_queue(), ^{
        UIViewController *presenter = frontWindow().rootViewController;
        while (presenter.presentedViewController) presenter = presenter.presentedViewController;
        if (!presenter.view.window || [presenter isKindOfClass:UIActivityViewController.class]) return;
        UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:@[message]
                                                                           applicationActivities:nil];
        UIPopoverPresentationController *popover = sheet.popoverPresentationController;
        if (popover) {
            popover.sourceView = presenter.view;
            CGRect bounds = presenter.view.bounds;
            popover.sourceRect = CGRectMake(CGRectGetMidX(bounds), CGRectGetMidY(bounds), 1, 1);
            popover.permittedArrowDirections = 0;
        }
        [presenter presentViewController:sheet animated:YES completion:nil];
    });
}
@end
