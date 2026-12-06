import { createConnection, createServer, type Socket } from 'node:net';

/** Firefox's developer RDP, used only in an isolated test profile on localhost.
 * Temporary installation uses the same addonsActor operation as Mozilla web-ext.
 */
export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No local Firefox test port');
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}

type Packet = Record<string, unknown> & { from?: string; error?: string; message?: string };
export class FirefoxAddons {
  private buffer = Buffer.alloc(0);
  private pending = new Map<string, { resolve: (value: Packet) => void; reject: (error: Error) => void }>();
  private events = new Set<(packet: Packet) => void>();
  private frames = new Map<string, { actor: string; url?: string; consoleActor?: string }>();
  private constructor(private socket: Socket) {}

  static connect(port: number): Promise<FirefoxAddons> {
    return new Promise((resolve, reject) => {
      const socket = createConnection({ port, host: '127.0.0.1' });
      const client = new FirefoxAddons(socket);
      const timer = setTimeout(() => { socket.destroy(); reject(new Error('Firefox RDP greeting timed out')); }, 5000);
      socket.on('error', error => { clearTimeout(timer); reject(error); client.fail(error); });
      socket.on('close', () => client.fail(new Error('Firefox RDP closed')));
      socket.on('data', data => {
        client.buffer = Buffer.concat([client.buffer, data]);
        while (client.buffer.length) {
          const colon = client.buffer.indexOf(':');
          if (colon < 0) break;
          const length = Number(client.buffer.subarray(0, colon).toString('ascii'));
          if (!Number.isSafeInteger(length) || length < 0 || length > 10000000) {
            clearTimeout(timer); const error = new Error('Invalid Firefox RDP frame'); reject(error); client.fail(error); socket.destroy(); return;
          }
          if (client.buffer.length < colon + 1 + length) break;
          const bytes = client.buffer.subarray(colon + 1, colon + 1 + length);
          client.buffer = client.buffer.subarray(colon + 1 + length);
          let packet: Packet;
          try { packet = JSON.parse(bytes.toString('utf8')) as Packet; }
          catch { clearTimeout(timer); const error = new Error('Invalid Firefox RDP JSON'); reject(error); client.fail(error); socket.destroy(); return; }
          if (packet.applicationType === 'browser') { clearTimeout(timer); resolve(client); }
          if (typeof packet.type === 'string') {
            if (packet.type === 'target-available-form') {
              const frame = packet.target as { actor: string; url?: string; consoleActor?: string };
              client.frames.set(frame.actor, frame);
            }
            if (packet.type === 'target-destroyed-form') client.frames.delete((packet.target as { actor: string }).actor);
            client.events.forEach(listener => listener(packet));
            continue;
          }
          const pending = client.pending.get(packet.from ?? '');
          if (pending) {
            client.pending.delete(packet.from!);
            if (packet.error) pending.reject(new Error(`${packet.error}: ${packet.message}`));
            else pending.resolve(packet);
          }
        }
      });
    });
  }
  private fail(error: Error) { for (const waiter of this.pending.values()) waiter.reject(error); this.pending.clear(); }
  request(to: string, type: string, payload: Record<string, unknown> = {}): Promise<Packet> {
    if (this.pending.has(to)) throw new Error('Concurrent Firefox RDP actor request');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(to); reject(new Error(`Firefox RDP ${type} timed out`)); }, 15000);
      this.pending.set(to, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
      const bytes = Buffer.from(JSON.stringify({ to, type, ...payload }));
      this.socket.write(Buffer.concat([Buffer.from(`${bytes.length}:`), bytes]));
    });
  }
  async install(directory: string): Promise<void> {
    const root = await this.request('root', 'getRoot');
    if (typeof root.addonsActor !== 'string') throw new Error('Firefox has no temporary add-on actor');
    await this.request(root.addonsActor, 'installTemporaryAddon', { addonPath: directory, openDevTools: false });
  }
  private event(predicate: (packet: Packet) => boolean): Promise<Packet> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.events.delete(listener); reject(new Error('Firefox RDP event timed out')); }, 15000);
      const listener = (packet: Packet) => { if (predicate(packet)) { clearTimeout(timer); this.events.delete(listener); resolve(packet); } };
      this.events.add(listener);
    });
  }
  async backgroundConsole(descriptor: string): Promise<string> {
    const form = await this.request(descriptor, 'getWatcher', { isServerTargetSwitchingEnabled: true });
    const watcher = (form.actor ?? (form.watcher as { actor?: string } | undefined)?.actor) as string | undefined;
    if (!watcher) throw new Error(`Missing Firefox watcher: ${JSON.stringify(form)}`);
    const target = this.event(packet => packet.type === 'target-available-form' && packet.from === watcher
      && (packet.target as { url?: string })?.url?.startsWith('moz-extension://') === true);
    await this.request(watcher, 'watchTargets', { targetType: 'frame' });
    const packet = await target;
    const consoleActor = (packet.target as { consoleActor?: string })?.consoleActor;
    if (!consoleActor) throw new Error(`Missing Firefox extension console: ${JSON.stringify(packet)}`);
    return consoleActor;
  }
  async evaluate(consoleActor: string, text: string): Promise<Packet> {
    const result = this.event(packet => packet.type === 'evaluationResult' && packet.from === consoleActor);
    await this.request(consoleActor, 'evaluateJSAsync', { text });
    const packet = await result;
    if (packet.hasException || packet.exceptionMessage) throw new Error(`Firefox extension evaluation: ${packet.exceptionMessage}`);
    return packet;
  }
  consoleForUrl(fragment: string): string | undefined {
    return [...this.frames.values()].find(frame => frame.url?.includes(fragment))?.consoleActor;
  }
  close() { this.socket.destroy(); }
}
