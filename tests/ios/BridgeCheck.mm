#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>
#import <objc/message.h>
#import <objc/runtime.h>
#import <CoreHaptics/CoreHaptics.h>
#include "../../platform/ios/ClassroomFeedback.hpp"
#include <cassert>
#include <cstdio>
#include <set>
#include <string>

int main(int argc, const char **argv) {
    @autoreleasepool {
        Class bridge = NSClassFromString(@"ClassroomIOSBridge");
        assert(bridge != Nil);
        for (NSString *name in @[@"vibrate:", @"tone:", @"shareText:"]) {
            SEL selector = NSSelectorFromString(name);
            NSMethodSignature *method = [bridge methodSignatureForSelector:selector];
            assert(method && method.numberOfArguments == 3);
            assert(std::strcmp(method.methodReturnType, "v") == 0);
            assert(*[method getArgumentTypeAtIndex:2] == '@');
            // Cocos JSB looks up the Objective-C class and selector dynamically.
            // An empty argument avoids opening a system sheet or playing on the host.
            reinterpret_cast<void (*)(id, SEL, id)>(objc_msgSend)(bridge, selector, nil);
        }
        std::puts("[PASS] Objective-C runtime resolved three class selectors with object parameters");

        const auto warning = classroom::pulseForMilliseconds(40);
        const auto danger = classroom::pulseForMilliseconds(400);
        assert(!warning.strong && danger.strong && danger.intensity > warning.intensity);
        assert(classroom::pulseForMilliseconds(-1).seconds == 0);
        assert(classroom::pulseForMilliseconds(2000).seconds == 1);
        for (auto pulse : {warning, danger}) {
            CHHapticEventParameter *strength = [[CHHapticEventParameter alloc]
                initWithParameterID:CHHapticEventParameterIDHapticIntensity value:pulse.intensity];
            CHHapticEvent *event = [[CHHapticEvent alloc] initWithEventType:CHHapticEventTypeHapticContinuous
                parameters:@[strength] relativeTime:0 duration:pulse.seconds];
            NSError *error = nil;
            CHHapticPattern *pattern = [[CHHapticPattern alloc] initWithEvents:@[event] parameters:@[] error:&error];
            assert(pattern && !error && std::abs(pattern.duration - pulse.seconds) < 1e-5);
        }
        assert(std::abs(warning.seconds - 0.04) < 1e-5 && std::abs(danger.seconds - 0.40) < 1e-5);
        std::puts("[PASS] Core Haptics accepted 40 ms and 400 ms continuous patterns");

        std::set<std::string> names;
        NSMutableArray<AVAudioPlayer *> *decoders = [[NSMutableArray alloc] init];
        for (const auto &voice : classroom::voiceCatalog()) {
            assert(names.insert(voice.name).second);
            assert(classroom::findVoice(voice.name) == &voice);
            const auto bytes = classroom::renderWav(voice);
            NSData *wav = [NSData dataWithBytes:bytes.data() length:bytes.size()];
            NSError *error = nil;
            AVAudioPlayer *decoder = [[AVAudioPlayer alloc] initWithData:wav fileTypeHint:AVFileTypeWAVE error:&error];
            if (error) std::fprintf(stderr, "decode %s: %s\n", voice.name, error.localizedDescription.UTF8String);
            assert(decoder && !error && decoder.numberOfChannels == 1);
            assert(std::abs(decoder.duration - voice.duration) <= 1.0 / classroom::sampleRate);
            double energy = 0;
            for (size_t i = 44; i < bytes.size(); i += 2) {
                const auto sample = static_cast<int16_t>(bytes[i] | (bytes[i + 1] << 8));
                energy += double(sample) * sample;
            }
            assert(energy / ((bytes.size() - 44) / 2) > 100);
            [decoders addObject:decoder];
        }
        assert(decoders.count == 17 && !classroom::findVoice("unknown"));
        std::puts("[PASS] AVFoundation opened 17 independent non-silent mono PCM clips with matching durations");

        assert(argc == 2);
        NSURL *folder = [NSURL fileURLWithFileSystemRepresentation:argv[1] isDirectory:YES relativeToURL:nil];
        NSError *listingError = nil;
        NSArray<NSURL *> *assets = [NSFileManager.defaultManager contentsOfDirectoryAtURL:folder
            includingPropertiesForKeys:nil options:0 error:&listingError];
        assert(assets && !listingError);
        NSUInteger clips = 0;
        for (NSURL *asset in assets) {
            if (![asset.pathExtension isEqualToString:@"mp3"]) continue;
            NSError *error = nil;
            AVAudioFile *file = [[AVAudioFile alloc] initForReading:asset commonFormat:AVAudioPCMFormatFloat32
                interleaved:NO error:&error];
            assert(file && !error && file.processingFormat.channelCount == 1);
            AVAudioPCMBuffer *buffer = [[AVAudioPCMBuffer alloc] initWithPCMFormat:file.processingFormat
                frameCapacity:8192];
            double peak = 0;
            while (file.framePosition < file.length) {
                assert([file readIntoBuffer:buffer error:&error] && !error);
                if (buffer.frameLength == 0) break;
                for (AVAudioFrameCount i = 0; i < buffer.frameLength; ++i) {
                    peak = std::max(peak, std::abs(double(buffer.floatChannelData[0][i])));
                }
            }
            assert(peak > .05 && peak < 1);
            ++clips;
        }
        assert(clips >= 23);
        std::printf("[PASS] AVFoundation decoded %lu shipped MP3 assets to non-silent PCM\n", (unsigned long)clips);
    }
    return 0;
}
