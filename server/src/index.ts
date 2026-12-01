import { randomInt } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { C2SMessage, Intent, RoomOptions, S2CMessage } from '../../shared/protocol';
import { ClassroomRoom, roomSettings, Student } from './ClassroomRoom';

interface Session {
  socket: WebSocket;
  room?: ClassroomRoom;
  student?: Student;
  alive: boolean;
  window: number;
  count: number;
}
function validIntent(value: unknown): value is Intent {
  if (!value || typeof value !== 'object' || !('kind' in value)) return false;
  switch (value.kind) {
    case 'eat':
    case 'stop':
    case 'water':
    case 'read':
    case 'hand':
    case 'shout':
      return true;
    case 'peek':
      return 'side' in value && (value.side === 'left' || value.side === 'right');
    case 'stare':
    case 'throw':
      return 'target' in value && typeof value.target === 'string' && value.target.length <= 64;
    case 'emote':
      return 'text' in value && typeof value.text === 'string' && value.text.length <= 8;
    case 'answer':
      return (
        'quizId' in value &&
        typeof value.quizId === 'string' &&
        'choice' in value &&
        typeof value.choice === 'number' &&
        Number.isInteger(value.choice)
      );
    default:
      return false;
  }
}
function parseMessage(raw: string): C2SMessage | undefined {
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    return;
  }
  if (!m || typeof m !== 'object') return;
  switch (m.type) {
    case 'create':
    case 'match':
    case 'join':
      if (
        typeof m.nick !== 'string' ||
        !m.nick.trim() ||
        m.nick.length > 24 ||
        !Number.isInteger(m.skin) ||
        m.skin < 1 ||
        m.skin > 4
      )
        return;
      if (m.type === 'create' && typeof m.solo !== 'boolean') return;
      if (m.type === 'join' && (typeof m.code !== 'string' || !/^\d{4}$/.test(m.code))) return;
      return m;
    case 'ping':
      if (Number.isFinite(m.time)) return m;
      return;
    case 'resume':
      if (
        typeof m.code === 'string' &&
        /^\d{4}$/.test(m.code) &&
        typeof m.token === 'string' &&
        m.token.length === 36
      )
        return m;
      return;
    case 'start':
    case 'settle':
    case 'leave':
      return m;
    case 'input':
      if (validIntent(m.input)) return m;
      return;
    default:
      return;
  }
}
export class RoomManager {
  readonly rooms = new Map<string, ClassroomRoom>();
  readonly sessions = new Map<WebSocket, Session>();
  private routes = new Map<string, Session>();
  private matches = new Set<string>();
  private clock: ReturnType<typeof setInterval>;
  private heartbeat: ReturnType<typeof setInterval>;
  constructor(readonly ws: WebSocketServer) {
    ws.on('connection', (socket) => this.connect(socket));
    this.clock = setInterval(() => this.step(), 100);
    this.heartbeat = setInterval(() => {
      for (const s of this.sessions.values()) {
        if (!s.alive) {
          s.socket.terminate();
          continue;
        }
        s.alive = false;
        s.socket.ping();
      }
    }, 15000);
  }
  private send(socket: WebSocket, msg: S2CMessage) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > 512 * 1024) {
      socket.terminate();
      return;
    }
    socket.send(JSON.stringify(msg));
  }
  private connect(socket: WebSocket) {
    const s: Session = { socket, alive: true, window: Date.now(), count: 0 };
    this.sessions.set(socket, s);
    socket.on('pong', () => {
      s.alive = true;
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      this.detach(s, false);
      this.sessions.delete(socket);
    });
    socket.on('message', (data, binary) => {
      if (binary) return;
      const now = Date.now();
      if (now - s.window >= 1000) {
        s.window = now;
        s.count = 0;
      }
      if (++s.count > 80) {
        socket.close(1008, 'Too many messages');
        return;
      }
      const message = parseMessage(data.toString());
      if (!message) {
        this.send(socket, { type: 'error', message: '消息格式不正确' });
        return;
      }
      try {
        this.handle(s, message);
      } catch (err) {
        this.send(socket, {
          type: 'error',
          message: err instanceof Error ? err.message : '房间操作失败',
        });
      }
    });
  }
  private newRoom(solo: boolean, options: RoomOptions) {
    if (this.rooms.size >= 9000) throw new Error('教室已满，请稍后再试');
    let number = randomInt(1000, 10000);
    while (this.rooms.has(String(number))) number = number === 9999 ? 1000 : number + 1;
    const room = new ClassroomRoom(
      String(number),
      solo,
      {
        send: (id, msg) => {
          const session = this.routes.get(id);
          if (session) this.send(session.socket, msg);
        },
        ended: (r) => this.remove(r),
      },
      Math.random,
      options,
    );
    this.rooms.set(room.state.code, room);
    return room;
  }
  private remove(room: ClassroomRoom) {
    this.rooms.delete(room.state.code);
    this.matches.delete(room.state.code);
    for (const id of room.students.keys()) {
      const session = this.routes.get(id);
      if (session) {
        session.student = undefined;
        session.room = undefined;
      }
      this.routes.delete(id);
    }
    room.students.clear();
    room.history.length = 0;
    room.state.players = [];
  }
  private detach(s: Session, permanent: boolean) {
    if (!s.room || !s.student) return;
    const room = s.room,
      student = s.student;
    s.room = undefined;
    s.student = undefined;
    this.routes.delete(student.pub.id);
    room.depart(student, permanent);
    if (!Array.from(room.students.values()).some((p) => !p.pub.bot)) this.remove(room);
  }
  private bind(s: Session, room: ClassroomRoom, student: Student) {
    s.room = room;
    s.student = student;
    student.pub.online = true;
    student.disconnectedAt = null;
    this.routes.set(student.pub.id, s);
    this.send(s.socket, {
      type: 'welcome',
      code: room.state.code,
      id: student.pub.id,
      token: student.token,
    });
  }
  private handle(s: Session, m: C2SMessage) {
    if (m.type === 'ping') {
      this.send(s.socket, { type: 'pong', time: m.time });
      return;
    }
    if (m.type === 'leave') {
      this.detach(s, true);
      return;
    }
    if (m.type === 'resume') {
      if (s.room) throw new Error('当前连接已入座');
      const room = this.rooms.get(m.code);
      const p =
        room && Array.from(room.students.values()).find((p) => p.token === m.token && !p.pub.bot);
      if (!room || !p || (p.disconnectedAt !== null && Date.now() - p.disconnectedAt > 30000))
        throw new Error('重连凭证已失效');
      const old = this.routes.get(p.pub.id);
      if (old && old !== s) {
        old.room = undefined;
        old.student = undefined;
        old.socket.close(1000, 'Reconnected');
      }
      this.bind(s, room, p);
      room.publish();
      return;
    }
    if (m.type === 'create' || m.type === 'join' || m.type === 'match') {
      if (s.room) throw new Error('请先离开当前教室');
      let room: ClassroomRoom | undefined;
      if (m.type === 'join') {
        room = this.rooms.get(m.code);
        if (room?.state.matchmaking) throw new Error('匹配教室请通过快速匹配加入');
      }
      if (m.type === 'create') room = this.newRoom(m.solo, { ...m, matchmaking: false });
      if (m.type === 'match') {
        const wanted = roomSettings({ ...m, matchmaking: true });
        room = Array.from(this.matches, (c) => this.rooms.get(c)).find(
          (r) =>
            r?.state.phase === 'lobby' &&
            r.students.size < wanted.humanTarget &&
            r.settings.humanTarget === wanted.humanTarget &&
            r.settings.sequenceLength === wanted.sequenceLength &&
            r.settings.foodPool.join(',') === wanted.foodPool.join(','),
        );
        if (!room) {
          room = this.newRoom(false, wanted);
          this.matches.add(room.state.code);
        }
      }
      if (!room) throw new Error('未找到该教室');
      const p = room.add(m.nick.trim(), m.skin);
      this.bind(s, room, p);
      if (
        room.state.solo ||
        (room.state.matchmaking && room.students.size === room.settings.humanTarget)
      ) {
        this.matches.delete(room.state.code);
        room.start();
      } else room.publish();
      return;
    }
    const { room, student } = s;
    if (!room || !student) throw new Error('请先加入教室');
    if (m.type === 'start') {
      if (room.state.hostId !== student.pub.id) throw new Error('请等房主开课');
      if (room.state.matchmaking) throw new Error('匹配教室达到所选真人数后自动开课');
      if (!room.state.solo && room.students.size < 2) throw new Error('至少两位同学入座后可开课');
      room.start();
    }
    if (m.type === 'input') {
      room.advanceTo(performance.now());
      room.input(student, m.input);
    }
    if (m.type === 'settle' && room.state.solo && student.pub.status !== 'ACTIVE') room.finish();
  }
  private step() {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      for (const p of room.students.values()) {
        if (!p.pub.bot && p.disconnectedAt !== null && now - p.disconnectedAt > 30000) {
          p.pub.bot = true;
          p.token = '';
          p.disconnectedAt = null;
        }
      }
      if (!Array.from(room.students.values()).some((p) => !p.pub.bot)) {
        this.remove(room);
        continue;
      }
      room.advanceTo(performance.now());
    }
  }
  diagnostics() {
    return {
      rooms: this.rooms.size,
      routes: this.routes.size,
      sessions: this.sessions.size,
      matchQueue: this.matches.size,
    };
  }
  dispose() {
    clearInterval(this.clock);
    clearInterval(this.heartbeat);
    for (const room of this.rooms.values()) this.remove(room);
    for (const s of this.sessions.values()) s.socket.terminate();
    this.sessions.clear();
  }
}
export async function startServer(port = 8787, host = '0.0.0.0') {
  const ws = new WebSocketServer({ host, port, maxPayload: 8192, perMessageDeflate: false });
  const manager = new RoomManager(ws);
  try {
    await new Promise<void>((resolve, reject) => {
      ws.once('listening', resolve);
      ws.once('error', reject);
    });
  } catch (error) {
    manager.dispose();
    throw error;
  }
  return {
    manager,
    port: (ws.address() as AddressInfo).port,
    close: () =>
      new Promise<void>((resolve) => {
        manager.dispose();
        ws.close(() => resolve());
      }),
  };
}
if (require.main === module) {
  startServer(Number(process.env.PORT || 8787), process.env.HOST || '0.0.0.0')
    .then(({ port, close }) => {
      console.log('课堂 WebSocket 已启动，端口 ' + port);
      for (const signal of ['SIGINT', 'SIGTERM'])
        process.once(signal, () => {
          void close();
        });
    })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    });
}
