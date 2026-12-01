import { native, sys } from 'cc';

export interface MiniSocket {
  onOpen(handler: () => void): void;
  onMessage(handler: (message: { data: string | ArrayBuffer }) => void): void;
  onClose(handler: () => void): void;
  onError(handler: () => void): void;
  send(options: { data: string }): void;
  close(options: object): void;
}
export interface MiniPlatform {
  vibrateShort?(options: { type: 'medium' }): void;
  vibrateLong?(options: object): void;
  shareAppMessage?(options: { title: string; query?: string }): void;
  setClipboardData?(options: { data: string }): void;
  connectSocket?(options: { url: string; success: () => void }): MiniSocket;
  createWebAudioContext?(): AudioContext;
  env?: { USER_DATA_PATH: string };
  getFileSystemManager?(): { writeFileSync(path: string, data: ArrayBuffer): void };
  createInnerAudioContext?(): {
    src: string;
    volume: number;
    play(): void;
    destroy(): void;
    onEnded(fn: () => void): void;
    onError(fn: () => void): void;
  };
  getLaunchOptionsSync?(): { query?: { room?: string } };
}
interface NativeReflection {
  // Creator 3.8 types describe the JNI form only. iOS takes an Objective-C selector and its arguments.
  callStaticMethod(className: string, method: string, ...args: (string | number)[]): unknown;
}
interface Host {
  tap?: MiniPlatform;
  wx?: MiniPlatform;
  webkitAudioContext?: typeof AudioContext;
  CLASSROOM_MEDIA_URL?: string;
  jsb?: { reflection?: NativeReflection };
}
export const host = globalThis as typeof globalThis & Host;

export class PlatformAdapter {
  static mini(): MiniPlatform | undefined {
    return sys.isNative ? undefined : (host.tap ?? host.wx);
  }

  private static callNative(method: 'vibrate' | 'tone' | 'shareText', arg: number | string) {
    if (!sys.isNative) return false;
    try {
      const bridge: NativeReflection | undefined = native.reflection ?? host.jsb?.reflection;
      if (!bridge) return false;
      if (sys.os === sys.OS.IOS) {
        return bridge.callStaticMethod('ClassroomIOSBridge', method + ':', arg) !== false;
      }
      if (sys.os === sys.OS.ANDROID && method !== 'shareText') {
        const signature = method === 'vibrate' ? '(I)V' : '(Ljava/lang/String;)V';
        return (
          bridge.callStaticMethod('com/cocos/game/ClassroomHaptics', method, signature, arg) !==
          false
        );
      }
    } catch {
      // A preview or custom native template can omit the optional bridge.
    }
    return false;
  }

  static playNativeTone(key: string) {
    return this.callNative('tone', key);
  }

  private static pulse(ms: number) {
    if (sys.isNative) {
      this.callNative('vibrate', ms);
      return;
    }
    const mini = this.mini();
    if (ms < 100 && mini?.vibrateShort) mini.vibrateShort({ type: 'medium' });
    else if (mini?.vibrateLong) mini.vibrateLong({});
    else globalThis.navigator?.vibrate?.(ms);
  }
  static vibrateWarning() {
    this.pulse(40);
    setTimeout(() => this.pulse(40), 120);
  }
  static vibrateDanger() {
    this.pulse(400);
  }

  static async share(text: string, room?: string) {
    if (sys.isNative) {
      if (!this.callNative('shareText', text)) native.copyTextToClipboard(text);
      return;
    }
    const mini = this.mini();
    if (mini?.shareAppMessage)
      mini.shareAppMessage({ title: text, query: room ? 'room=' + room : undefined });
    else if (mini?.setClipboardData) mini.setClipboardData({ data: text });
    else if (typeof globalThis.navigator?.share === 'function') await navigator.share({ text });
    else if (globalThis.navigator?.clipboard) await navigator.clipboard.writeText(text);
  }
  static shareRoomInvite(code: string) {
    return this.share('上课偷吃大作战 · 加入教室 ' + code, code);
  }
}
