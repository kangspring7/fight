package com.cocos.game;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

import java.util.Random;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/** JNI entry points for the zero-asset Android build. Call init in AppActivity.onCreate. */
public final class ClassroomHaptics {
    private static final int SAMPLE_RATE = 22050;
    private static final ThreadPoolExecutor VOICES = new ThreadPoolExecutor(
        4, 4, 15, TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(8),
        new ThreadPoolExecutor.DiscardOldestPolicy());
    private static volatile Context context;

    static {
        VOICES.allowCoreThreadTimeOut(true);
    }

    private ClassroomHaptics() {}

    public static void init(Context activity) {
        context = activity.getApplicationContext();
    }

    @SuppressWarnings("deprecation")
    public static void vibrate(int milliseconds) {
        Context app = context;
        if (app == null || milliseconds <= 0) return;
        Vibrator vibrator = (Vibrator) app.getSystemService(Context.VIBRATOR_SERVICE);
        if (vibrator == null || !vibrator.hasVibrator()) return;
        int duration = Math.min(milliseconds, 1000);
        if (Build.VERSION.SDK_INT >= 26) {
            vibrator.vibrate(VibrationEffect.createOneShot(duration, duration >= 400 ? 240 : 145));
        } else {
            vibrator.vibrate(duration);
        }
    }

    public static void tone(String name) {
        if (name != null) VOICES.execute(() -> play(name));
    }

    private static void play(String name) {
        int milliseconds = 210;
        double start = 350, end = 190, noise = 0.03, volume = 0.21;
        boolean pulse = false;
        switch (name) {
            case "sunny": milliseconds = 340; start = 1280; end = 2170; volume = 0.055; break;
            case "rainy": milliseconds = 750; noise = 0.94; volume = 0.12; break;
            case "foggy": milliseconds = 750; start = 74; end = 62; noise = 0.22; volume = 0.08; break;
            case "lecture": start = 150; end = 105; pulse = true; volume = 0.14; break;
            case "slurp": milliseconds = 310; start = 450; end = 1250; noise = 0.27; break;
            case "crunch": milliseconds = 130; noise = 0.93; pulse = true; break;
            case "spicy": milliseconds = 90; noise = 0.57; break;
            case "water_open": milliseconds = 90; start = 1380; end = 240; noise = 0.35; break;
            case "soda_open": milliseconds = 260; noise = 0.83; break;
            case "burp": milliseconds = 360; start = 143; end = 62; pulse = true; break;
            case "tofu": start = 220; end = 108; noise = 0.19; break;
            case "bubble": milliseconds = 90; start = 1110; end = 90; break;
            case "timi": milliseconds = 490; start = 587; end = 880; break;
            case "shout": milliseconds = 420; start = 208; end = 488; pulse = true; break;
            case "warn": milliseconds = 390; start = 630; end = 1090; break;
            case "correct": milliseconds = 260; start = 520; end = 1040; break;
            case "wrong": milliseconds = 260; start = 280; end = 110; break;
        }
        short[] data = new short[SAMPLE_RATE * milliseconds / 1000];
        Random random = new Random();
        double phase = 0, filtered = 0;
        for (int i = 0; i < data.length; i++) {
            double progress = (double)i / data.length;
            double frequency = "timi".equals(name) ? (progress < 0.46 ? start : end) :
                start + (end - start) * progress;
            phase += 2 * Math.PI * frequency / SAMPLE_RATE;
            double attack = Math.min(1, i / 100.0);
            double envelope = attack * Math.pow(1 - progress, 1.3);
            if (pulse) envelope *= 0.65 + 0.35 * Math.cos(progress * 29);
            filtered = 0.55 * filtered + 0.45 * (2 * random.nextDouble() - 1);
            data[i] = (short)(32767 * volume * envelope *
                ((1 - noise) * Math.sin(phase) + noise * filtered));
        }
        AudioTrack track = null;
        try {
            AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            AudioFormat format = new AudioFormat.Builder().setSampleRate(SAMPLE_RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build();
            track = new AudioTrack(attributes, format, data.length * 2,
                AudioTrack.MODE_STATIC, AudioManager.AUDIO_SESSION_ID_GENERATE);
            if (track.write(data, 0, data.length) != data.length) return;
            track.play();
            Thread.sleep(milliseconds + 35L);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        } catch (RuntimeException unavailable) {
            Log.w("ClassroomAudio", "AudioTrack unavailable", unavailable);
        } finally {
            if (track != null) track.release();
        }
    }
}
