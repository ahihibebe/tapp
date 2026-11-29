const VISITOR_ID_KEY = 'tapp_visitor_id_v1';
const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const PRESENCE_TOPIC_PREFIX = 'tapp/ahihibebe/v1/presence/';
const PEER_TTL_MS = 90_000;
const HEARTBEAT_MS = 22_000;

export function getSessionVisitorId(): string {
  try {
    const existing = sessionStorage.getItem(VISITOR_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,48}$/.test(existing)) {
      return existing;
    }
    const created = `${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 10)}`;
    sessionStorage.setItem(VISITOR_ID_KEY, created);
    return created;
  } catch {
    return `${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 10)}`;
  }
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeVarInt(value: number): number[] {
  const bytes: number[] = [];
  let x = value;
  do {
    let encoded = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encoded |= 0x80;
    bytes.push(encoded);
  } while (x > 0);
  return bytes;
}

function encodeUtf8String(str: string): Uint8Array {
  const utf8 = textEncoder.encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

function buildMqttPacket(fixedHeader: number, body: Uint8Array): Uint8Array {
  const remLen = new Uint8Array(encodeVarInt(body.length));
  return concatBytes(new Uint8Array([fixedHeader]), remLen, body);
}

function buildConnectPacket(
  clientId: string,
  willTopic: string,
  keepAliveSec: number
): Uint8Array {
  const protoName = encodeUtf8String('MQTT');
  const protoLevel = new Uint8Array([4]);
  // CleanSession (0x02) + WillFlag (0x04) + WillRetain (0x20) = 0x26
  const connectFlags = new Uint8Array([0x26]);
  const keepAlive = new Uint8Array([
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff,
  ]);
  const payload = concatBytes(
    encodeUtf8String(clientId),
    encodeUtf8String(willTopic),
    encodeUtf8String('')
  );
  return buildMqttPacket(
    0x10,
    concatBytes(protoName, protoLevel, connectFlags, keepAlive, payload)
  );
}

function buildSubscribePacket(packetId: number, topicFilter: string): Uint8Array {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const filter = encodeUtf8String(topicFilter);
  const qos = new Uint8Array([0x00]);
  return buildMqttPacket(0x82, concatBytes(pid, filter, qos));
}

function buildPublishPacket(
  topic: string,
  payloadStr: string,
  retain: boolean
): Uint8Array {
  const header = retain ? 0x31 : 0x30;
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(payloadStr);
  return buildMqttPacket(header, concatBytes(topicBytes, payloadBytes));
}

export function startGlobalMqttPresence(
  visitorId: string,
  onCountChange: (count: number) => void
): () => void {
  let disposed = false;
  let brokerIdx = 0;
  let ws: WebSocket | null = null;
  let heartbeatTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let pruneTimer: number | null = null;
  let rxBuffer: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
  let lastReported = 0;

  const peers = new Map<string, number>();
  const ownTopic = `${PRESENCE_TOPIC_PREFIX}${visitorId}`;
  const clientId = `tapp_${visitorId}`.slice(0, 40);

  const emitCount = () => {
    if (disposed) return;
    const now = Date.now();
    peers.set(visitorId, now);
    for (const [id, seenAt] of peers.entries()) {
      if (id !== visitorId && now - seenAt > PEER_TTL_MS) {
        peers.delete(id);
      }
    }
    const next = Math.max(1, peers.size);
    if (next !== lastReported) {
      lastReported = next;
      onCountChange(next);
    }
  };

  const sendBytes = (bytes: Uint8Array) => {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const copy = new Uint8Array(new ArrayBuffer(bytes.length));
      copy.set(bytes);
      ws.send(copy);
    }
  };

  const publishOwnState = (alive: boolean) => {
    const payload = alive ? JSON.stringify({ ts: Date.now() }) : '';
    sendBytes(buildPublishPacket(ownTopic, payload, true));
  };

  const handlePacket = (header: number, body: Uint8Array) => {
    const packetType = header & 0xf0;
    if (packetType === 0x20 && body.length >= 2 && body[1] === 0) {
      // CONNACK accepted
      sendBytes(buildSubscribePacket(1, `${PRESENCE_TOPIC_PREFIX}+`));
      publishOwnState(true);
      emitCount();
      return;
    }

    if (packetType === 0x30 && body.length >= 2) {
      // PUBLISH
      const topicLen = (body[0] << 8) | body[1];
      let offset = 2 + topicLen;
      if (offset > body.length) return;
      const topic = textDecoder.decode(body.subarray(2, offset));
      const qos = (header >> 1) & 0x03;
      if (qos > 0) offset += 2;
      if (offset > body.length) return;
      const payloadStr = textDecoder.decode(body.subarray(offset));

      if (!topic.startsWith(PRESENCE_TOPIC_PREFIX)) return;
      const peerId = topic.slice(PRESENCE_TOPIC_PREFIX.length);
      if (!peerId) return;

      if (!payloadStr) {
        peers.delete(peerId);
        emitCount();
        return;
      }

      try {
        const parsed = JSON.parse(payloadStr) as { ts?: number };
        const ts = typeof parsed.ts === 'number' ? parsed.ts : 0;
        const now = Date.now();
        // Ignore stale retained entries from ungraceful old sessions
        if (ts > 0 && now - ts < PEER_TTL_MS && ts - now < 60_000) {
          peers.set(peerId, now);
          emitCount();
        } else if (peerId !== visitorId) {
          peers.delete(peerId);
          emitCount();
        }
      } catch {
        // Ignore malformed payload
      }
    }
  };

  const parseIncoming = (chunk: Uint8Array) => {
    rxBuffer = concatBytes(rxBuffer, chunk);
    while (rxBuffer.length >= 2) {
      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let hasFullVarInt = false;

      while (idx < rxBuffer.length && idx <= 4) {
        const b = rxBuffer[idx];
        remLen += (b & 0x7f) * multiplier;
        idx++;
        if ((b & 0x80) === 0) {
          hasFullVarInt = true;
          break;
        }
        multiplier *= 128;
      }

      if (!hasFullVarInt) break;
      const totalLen = idx + remLen;
      if (rxBuffer.length < totalLen) break;

      const header = rxBuffer[0];
      const body = rxBuffer.subarray(idx, totalLen);
      rxBuffer = concatBytes(rxBuffer.subarray(totalLen));
      handlePacket(header, body);
    }
  };

  const stopTimers = () => {
    if (heartbeatTimer !== null) {
      window.clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const connect = () => {
    if (disposed || typeof WebSocket === 'undefined') return;
    stopTimers();
    rxBuffer = new Uint8Array(new ArrayBuffer(0));

    const url = MQTT_BROKERS[brokerIdx % MQTT_BROKERS.length];
    try {
      ws = new WebSocket(url, 'mqtt');
      ws.binaryType = 'arraybuffer';
    } catch {
      brokerIdx++;
      reconnectTimer = window.setTimeout(connect, 4000);
      return;
    }

    ws.onopen = () => {
      if (disposed) {
        ws?.close();
        return;
      }
      sendBytes(buildConnectPacket(clientId, ownTopic, 30));
      heartbeatTimer = window.setInterval(() => {
        sendBytes(new Uint8Array([0xc0, 0x00])); // PINGREQ
        publishOwnState(true);
        emitCount();
      }, HEARTBEAT_MS);
    };

    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        parseIncoming(new Uint8Array(ev.data));
      }
    };

    ws.onerror = () => {
      // Handled in onclose
    };

    ws.onclose = () => {
      stopTimers();
      ws = null;
      if (!disposed) {
        brokerIdx++;
        reconnectTimer = window.setTimeout(connect, 3500);
      }
    };
  };

  const handlePageHide = () => {
    publishOwnState(false);
    sendBytes(new Uint8Array([0xe0, 0x00])); // DISCONNECT
  };

  window.addEventListener('pagehide', handlePageHide);
  window.addEventListener('beforeunload', handlePageHide);

  pruneTimer = window.setInterval(emitCount, 15_000);
  emitCount();
  connect();

  return () => {
    disposed = true;
    window.removeEventListener('pagehide', handlePageHide);
    window.removeEventListener('beforeunload', handlePageHide);
    if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
    if (pruneTimer !== null) window.clearInterval(pruneTimer);
    stopTimers();
    try {
      publishOwnState(false);
      sendBytes(new Uint8Array([0xe0, 0x00]));
      ws?.close();
    } catch {
      // ignore close errors
    }
  };
}
