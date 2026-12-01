#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <vector>

namespace classroom {

struct Pulse {
    double seconds;
    float intensity;
    float sharpness;
    bool strong;
};

inline Pulse pulseForMilliseconds(int ms) {
    const bool strong = ms >= 400;
    return {std::max(0, std::min(1000, ms)) / 1000.0, strong ? 1.0f : 0.56f,
            strong ? 0.8f : 0.42f, strong};
}

enum class Wave { Sine, Triangle, Square, Saw, Noise, Chirp };
struct Voice {
    const char *name;
    Wave wave;
    double fromHz;
    double toHz;
    double duration;
    double gain;
};

constexpr int sampleRate = 22050;
// A chirp has two notes. Weather beds follow the cadence set by AudioManager.update.
inline const std::array<Voice, 17> &voiceCatalog() {
    static constexpr std::array<Voice, 17> voices = {{
        {"sunny", Wave::Chirp, 1500, 2150, 0.34, 0.055},
        {"rainy", Wave::Noise, 1700, 1250, 0.80, 0.12},
        {"foggy", Wave::Noise, 150, 220, 0.80, 0.09},
        {"lecture", Wave::Triangle, 180, 105, 0.16, 0.10},
        {"slurp", Wave::Saw, 245, 960, 0.34, 0.21},
        {"crunch", Wave::Noise, 3800, 1250, 0.13, 0.42},
        {"spicy", Wave::Noise, 1800, 570, 0.09, 0.27},
        {"water_open", Wave::Square, 1450, 270, 0.08, 0.19},
        {"soda_open", Wave::Noise, 4400, 500, 0.26, 0.34},
        {"burp", Wave::Saw, 155, 51, 0.36, 0.25},
        {"tofu", Wave::Triangle, 355, 135, 0.12, 0.19},
        {"bubble", Wave::Sine, 1120, 90, 0.10, 0.26},
        {"timi", Wave::Chirp, 587, 880, 0.43, 0.24},
        {"shout", Wave::Saw, 225, 580, 0.40, 0.23},
        {"warn", Wave::Square, 590, 1120, 0.27, 0.17},
        {"correct", Wave::Sine, 490, 970, 0.28, 0.24},
        {"wrong", Wave::Triangle, 245, 85, 0.26, 0.24},
    }};
    return voices;
}

inline const Voice *findVoice(const char *name) {
    if (name) {
        for (const Voice &voice : voiceCatalog()) {
            if (std::strcmp(voice.name, name) == 0) return &voice;
        }
    }
    return nullptr;
}

inline void appendLE(std::vector<uint8_t> &out, uint32_t value, int bytes) {
    for (int i = 0; i < bytes; ++i) out.push_back(static_cast<uint8_t>(value >> (8 * i)));
}

// Standard PCM16 mono RIFF so the same synthesis can be decoded by AVAudioPlayer off-device.
inline std::vector<uint8_t> renderWav(const Voice &voice) {
    const uint32_t frames = static_cast<uint32_t>(std::lround(voice.duration * sampleRate));
    const uint32_t pcmBytes = frames * 2;
    std::vector<uint8_t> out;
    out.reserve(44 + pcmBytes);
    out.insert(out.end(), {'R','I','F','F'}); appendLE(out, 36 + pcmBytes, 4);
    out.insert(out.end(), {'W','A','V','E','f','m','t',' '});
    appendLE(out, 16, 4); appendLE(out, 1, 2); appendLE(out, 1, 2);
    appendLE(out, sampleRate, 4); appendLE(out, sampleRate * 2, 4);
    appendLE(out, 2, 2); appendLE(out, 16, 2);
    out.insert(out.end(), {'d','a','t','a'}); appendLE(out, pcmBytes, 4);

    constexpr double tau = 6.283185307179586;
    uint32_t noise = 0x636c6173;
    double phase = 0.0, filtered = 0.0;
    for (uint32_t i = 0; i < frames; ++i) {
        const double t = static_cast<double>(i) / frames;
        double hz = voice.fromHz + (voice.toHz - voice.fromHz) * t;
        if (voice.wave == Wave::Chirp) hz = t < 0.46 ? voice.fromHz : voice.toHz;
        phase += hz / sampleRate;
        phase -= std::floor(phase);
        double value = 0.0;
        switch (voice.wave) {
            case Wave::Chirp:
            case Wave::Sine: value = std::sin(tau * phase); break;
            case Wave::Saw: value = 2.0 * phase - 1.0; break;
            case Wave::Square: value = phase < 0.5 ? 1.0 : -1.0; break;
            case Wave::Triangle: value = 1.0 - 4.0 * std::abs(phase - 0.5); break;
            case Wave::Noise:
                noise = noise * 1664525u + 1013904223u;
                filtered += (1.0 - std::exp(-tau * hz / sampleRate)) *
                            ((noise / 2147483648.0 - 1.0) - filtered);
                value = filtered;
                break;
        }
        double envelope = std::min(1.0, i / 100.0) * std::min(1.0, (frames - 1 - i) / 180.0);
        if (voice.duration < 0.75) envelope *= 1.0 - 0.7 * t;
        if (voice.wave == Wave::Chirp && t >= 0.42 && t < 0.47) envelope = 0;
        const auto sample = static_cast<int16_t>(std::lround(value * envelope * voice.gain * 32767));
        appendLE(out, static_cast<uint16_t>(sample), 2);
    }
    return out;
}

} // namespace classroom
