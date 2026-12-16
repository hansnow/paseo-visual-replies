// Portions adapted from T3 Code (https://github.com/pingdotgg/t3code), MIT License, Copyright (c) 2026 T3 Tools Inc.
/// <reference types="node" />
import dns from "node:dns/promises";
import net from "node:net";
import os from "node:os";

const LOCAL_ADDRESSES = new net.BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const) {
  LOCAL_ADDRESSES.addSubnet(network, prefix, "ipv4");
}

for (const [network, prefix] of [
  ["::", 96],
  ["64:ff9b:1::", 48],
  ["2001::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  LOCAL_ADDRESSES.addSubnet(network, prefix, "ipv6");
}

const FAKE_IP = new net.BlockList();
FAKE_IP.addSubnet("198.18.0.0", 15, "ipv4");
const MAX_FAKE_IP_HOSTS = 3;

const NAT64 = new net.BlockList();
NAT64.addSubnet("64:ff9b::", 96, "ipv6");
const SIX_TO_FOUR = new net.BlockList();
SIX_TO_FOUR.addSubnet("2002::", 16, "ipv6");

function ipv6Groups(address: string): number[] {
  const bare = address.split("%", 1)[0]!;
  const dotted = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(bare);
  const text = dotted
    ? `${bare.slice(0, dotted.index)}${((+dotted[1]! << 8) | +dotted[2]!).toString(16)}:${((+dotted[3]! << 8) | +dotted[4]!).toString(16)}`
    : bare;
  const [head = "", tail] = text.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const fill = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(fill).fill("0"), ...right].map((g) => Number.parseInt(g, 16));
}

function embeddedIPv4(address: string): string | undefined {
  const at = NAT64.check(address, "ipv6") ? 6 : SIX_TO_FOUR.check(address, "ipv6") ? 1 : -1;
  if (at === -1) return undefined;
  const groups = ipv6Groups(address);
  const high = groups[at] ?? 0;
  const low = groups[at + 1] ?? 0;
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
}

function ownAddresses(): net.BlockList {
  const own = new net.BlockList();
  for (const entry of Object.values(os.networkInterfaces()).flat()) {
    if (entry) {
      own.addAddress(entry.address, entry.family === "IPv6" ? "ipv6" : "ipv4");
    }
  }
  return own;
}

function isLocalAddress(address: string, family: number): boolean {
  const type = family === 6 ? "ipv6" : "ipv4";
  if (LOCAL_ADDRESSES.check(address, type) || ownAddresses().check(address, type)) {
    return true;
  }
  const embedded = family === 6 ? embeddedIPv4(address) : undefined;
  return embedded !== undefined && isLocalAddress(embedded, 4);
}

async function resolvePublicAddresses(
  host: string,
  fakeIpHosts: Map<string, string>,
): Promise<Array<{ address: string; family: number }> | undefined> {
  const ipVersion = net.isIP(host);
  const addresses =
    ipVersion !== 0
      ? [{ address: host, family: ipVersion }]
      : await dns.lookup(host, { all: true, verbatim: true }).catch(() => []);
  if (addresses.length === 0) return undefined;

  const hasLocal = addresses.some(({ address, family }) => isLocalAddress(address, family));
  if (!hasLocal) return addresses;

  const isFakeIp =
    ipVersion === 0 &&
    addresses.every(({ address, family }) => family === 4 && FAKE_IP.check(address, "ipv4"));
  if (isFakeIp && fakeIpHosts.size < MAX_FAKE_IP_HOSTS && !fakeIpHosts.has(host)) {
    fakeIpHosts.set(host, addresses[0]!.address);
  }
  return undefined;
}

const socksReply = (code: number) => Buffer.from([5, code, 0, 1, 0, 0, 0, 0, 0, 0]);
const MAX_EARLY_BYTES = 64 * 1024;

function readSocksRequest(data: Buffer) {
  if (data.length < 5) return "short" as const;
  if (data[0] !== 5 || data[2] !== 0) return undefined;
  const type = data[3];
  const end = type === 1 ? 10 : type === 3 ? 7 + data[4]! : type === 4 ? 22 : -1;
  if (end === -1) return undefined;
  if (data.length < end) return "short" as const;
  const host =
    type === 1
      ? [...data.subarray(4, 8)].join(".")
      : type === 3
        ? data.subarray(5, 5 + data[4]!).toString("latin1")
        : Array.from({ length: 8 }, (_, index) =>
            data.readUInt16BE(4 + index * 2).toString(16),
          ).join(":");
  return { command: data[1], host, port: data.readUInt16BE(end - 2), rest: data.subarray(end) };
}

export interface PublicProxyHandle {
  readonly port: number;
  readonly fakeIpHosts: ReadonlyMap<string, string>;
  close(): Promise<void>;
}

export async function startPublicProxy(): Promise<PublicProxyHandle> {
  return new Promise((resolve, reject) => {
    const sockets = new Set<net.Socket>();
    const fakeIpHosts = new Map<string, string>();

    const track = (socket: net.Socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      socket.on("error", () => socket.destroy());
      return socket;
    };

    const refuse = (client: net.Socket, code: number) => {
      client.end(socksReply(code), () => client.destroy());
    };

    const server = net.createServer((client) => {
      track(client);
      let data = Buffer.alloc(0);
      let greeted = false;

      const onData = (chunk: Buffer) => {
        data = Buffer.concat([data, chunk]);
        if (!greeted) {
          if (data.length < 2 || data.length < 2 + data[1]!) return;
          if (data[0] !== 5 || !data.subarray(2, 2 + data[1]!).includes(0)) {
            client.end(Buffer.from([5, 0xff]));
            return;
          }
          data = data.subarray(2 + data[1]!);
          greeted = true;
          client.write(Buffer.from([5, 0]));
        }

        const req = readSocksRequest(data);
        if (req === "short") return;
        client.off("data", onData);
        if (req === undefined || req.command !== 1 || req.port === 0) {
          refuse(client, 7);
          return;
        }

        const early: Buffer[] = [req.rest];
        let earlyBytes = req.rest.length;
        const holdEarly = (c: Buffer) => {
          earlyBytes += c.length;
          if (earlyBytes > MAX_EARLY_BYTES) {
            client.destroy();
            return;
          }
          early.push(c);
        };
        client.on("data", holdEarly);

        void resolvePublicAddresses(req.host, fakeIpHosts).then((addresses) => {
          if (client.destroyed) return;
          client.off("data", holdEarly);
          if (!addresses) {
            refuse(client, 2);
            return;
          }
          client.pause();
          const upstream = track(
            net.connect({
              host: req.host,
              port: req.port,
              autoSelectFamily: true,
              lookup: (_host, options, cb) => {
                if (options.all) {
                  cb(null, addresses);
                } else {
                  cb(null, addresses[0]!.address, addresses[0]!.family);
                }
              },
            }),
          );
          upstream.once("connect", () => {
            client.write(socksReply(0));
            for (const item of early) upstream.write(item);
            upstream.pipe(client);
            client.pipe(upstream);
          });
          upstream.on("close", () => client.destroy());
          client.on("close", () => upstream.destroy());
        });
      };

      client.on("data", onData);
    });

    let listening = false;
    server.on("error", (err) => {
      if (!listening) reject(err);
    });

    server.listen(0, "127.0.0.1", () => {
      listening = true;
      const addr = server.address();
      const port = typeof addr === "object" && addr !== null ? addr.port : 0;
      resolve({
        port,
        fakeIpHosts,
        close: () =>
          new Promise<void>((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}
