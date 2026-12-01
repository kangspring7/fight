import { C2SMessage, S2CMessage } from '../protocol';
import { PlatformAdapter } from './PlatformAdapter';

export class NetClient {
  id = '';
  code = '';
  latency = 0;
  private token = '';
  private address = '';
  private generation = 0;
  private connected = false;
  private retrySince = 0;
  private retry?: ReturnType<typeof setTimeout>;
  private ping?: ReturnType<typeof setInterval>;
  private write?: (text: string) => void;
  private shutdown?: () => void;
  constructor(
    private receive: (msg: S2CMessage) => void,
    private status: (message: string) => void,
    private lost: () => void,
  ) {}

  enter(url: string, message: C2SMessage) {
    if (!/^wss?:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(url.trim())) {
      this.status('请输入有效的 ws:// 或 wss:// 地址');
      return;
    }
    this.close();
    this.address = url.trim();
    this.connect(message);
  }
  private connect(first: C2SMessage) {
    const attempt = ++this.generation;
    const active = () => attempt === this.generation;
    const open = () => {
      if (!active()) return;
      this.connected = true;
      this.send(first);
      this.ping = setInterval(() => this.send({ type: 'ping', time: Date.now() }), 3000);
    };
    const fail = () => {
      if (!active()) return;
      this.resetTransport();
      if (!this.token) {
        this.status('连接失败，请检查地址与服务器');
        return;
      }
      this.retrySince ||= Date.now();
      if (Date.now() - this.retrySince > 30000) {
        this.close();
        this.lost();
        this.status('座位已过保留期限，请重新入场');
        return;
      }
      this.status('连接中断，正在重新入座…');
      this.retry = setTimeout(
        () => this.connect({ type: 'resume', code: this.code, token: this.token }),
        800,
      );
    };
    const message = (body: string | ArrayBuffer) => {
      if (!active() || typeof body !== 'string') return;
      let msg: S2CMessage;
      try {
        msg = JSON.parse(body) as S2CMessage;
      } catch {
        this.status('收到无法识别的课堂消息');
        return;
      }
      if (msg.type === 'welcome') {
        this.id = msg.id;
        this.code = msg.code;
        this.token = msg.token;
        this.retrySince = 0;
        this.status('');
      } else if (msg.type === 'settlement') {
        this.token = '';
        this.retrySince = 0;
      } else if (msg.type === 'pong') this.latency = Math.max(0, Date.now() - msg.time);
      else if (msg.type === 'error' && first.type === 'resume' && this.retrySince) {
        this.close();
        this.lost();
        this.status(msg.message);
        return;
      }
      this.receive(msg);
    };
    try {
      const mini = PlatformAdapter.mini();
      if (mini?.connectSocket) {
        const ws = mini.connectSocket({ url: this.address, success: () => undefined });
        this.write = (text) => ws.send({ data: text });
        this.shutdown = () => ws.close({});
        ws.onOpen(open);
        ws.onMessage((e) => message(e.data));
        ws.onClose(fail);
        ws.onError(fail);
      } else {
        const ws = new WebSocket(this.address);
        this.write = (text) => ws.send(text);
        this.shutdown = () => ws.close();
        ws.onopen = open;
        ws.onmessage = (e) => message(e.data);
        ws.onclose = fail;
        ws.onerror = fail;
      }
      this.status(first.type === 'resume' ? '正在恢复课堂…' : '正在连接教室…');
    } catch {
      fail();
    }
  }
  send(msg: C2SMessage) {
    if (this.connected) this.write?.(JSON.stringify(msg));
  }
  private resetTransport() {
    this.generation++;
    this.connected = false;
    clearInterval(this.ping);
    clearTimeout(this.retry);
    const close = this.shutdown;
    this.shutdown = undefined;
    this.write = undefined;
    try {
      close?.();
    } catch {
      /* Transport may already have closed. */
    }
  }
  close() {
    this.resetTransport();
    this.token = '';
    this.code = '';
    this.id = '';
    this.retrySince = 0;
    this.latency = 0;
  }
}
