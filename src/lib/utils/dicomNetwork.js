import net from 'node:net';

export function testTcpConnectivity(host, port, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ...result, latencyMs: Date.now() - started });
    };

    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      done({
        reachable: true,
        status: 'Connected',
        message: `TCP connection succeeded to ${host}:${port}.`,
      });
    });

    socket.once('timeout', () => {
      done({
        reachable: false,
        status: 'Unreachable',
        code: 'ETIMEDOUT',
        message: `Connection timed out after ${timeoutMs}ms reaching ${host}:${port}.`,
      });
    });

    socket.once('error', (err) => {
      done({
        reachable: false,
        status: 'Unreachable',
        code: err.code || 'TCP_ERROR',
        message: `TCP error connecting to ${host}:${port}: ${err.message}`,
      });
    });

    try {
      socket.connect(Number(port), String(host).trim());
    } catch (err) {
      done({
        reachable: false,
        status: 'Error',
        code: 'INVALID_TARGET',
        message: `Invalid host or port (${host}:${port}): ${err.message}`,
      });
    }
  });
}

function padAeTitle(aeTitle) {
  const clean = String(aeTitle || 'RAHAT_SCU').trim().slice(0, 16);
  return Buffer.from(clean.padEnd(16, ' '), 'ascii');
}

function buildDicomItem(itemType, payloadBuffer) {
  const header = Buffer.alloc(4);
  header.writeUInt8(itemType, 0);
  header.writeUInt8(0x00, 1);
  header.writeUInt16BE(payloadBuffer.length, 2);
  return Buffer.concat([header, payloadBuffer]);
}

function buildAssociateRqPdu(callingAET, calledAET) {
  const appContext = buildDicomItem(0x10, Buffer.from('1.2.840.10008.3.1.1.1', 'ascii'));
  const abstractSyntax = buildDicomItem(0x30, Buffer.from('1.2.840.10008.1.1', 'ascii'));
  const transferSyntax = buildDicomItem(0x40, Buffer.from('1.2.840.10008.1.2', 'ascii'));

  const presCtxHeader = Buffer.from([0x01, 0x00, 0x00, 0x00]);
  const presCtx = buildDicomItem(0x20, Buffer.concat([presCtxHeader, abstractSyntax, transferSyntax]));

  const maxPduVal = Buffer.alloc(4);
  maxPduVal.writeUInt32BE(16384, 0);
  const maxPduItem = buildDicomItem(0x51, maxPduVal);
  const implUidItem = buildDicomItem(0x52, Buffer.from('1.2.826.0.1.3680043.8.498.1', 'ascii'));
  const implNameItem = buildDicomItem(0x55, Buffer.from('RAHAT_CT_SCU', 'ascii'));
  const userInfo = buildDicomItem(0x50, Buffer.concat([maxPduItem, implUidItem, implNameItem]));

  const fixedFields = Buffer.alloc(68, 0x00);
  fixedFields.writeUInt16BE(0x0001, 0);
  padAeTitle(calledAET).copy(fixedFields, 4);
  padAeTitle(callingAET).copy(fixedFields, 20);

  const variableData = Buffer.concat([fixedFields, appContext, presCtx, userInfo]);
  const pduHeader = Buffer.alloc(6);
  pduHeader.writeUInt8(0x01, 0);
  pduHeader.writeUInt8(0x00, 1);
  pduHeader.writeUInt32BE(variableData.length, 2);

  return Buffer.concat([pduHeader, variableData]);
}

export function testDicomAssociation({
  host,
  port,
  callingAET = 'RAHAT_ORTHANC',
  calledAET = 'HITACHI_CT_RCSC',
  timeoutMs = 5000,
}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ...result, latencyMs: Date.now() - started });
    };

    socket.setTimeout(timeoutMs);

    socket.once('connect', () => {
      socket.write(buildAssociateRqPdu(callingAET, calledAET));
    });

    socket.once('data', (chunk) => {
      const pduType = chunk[0];
      if (pduType === 0x02) {
        socket.write(Buffer.from([0x05, 0x00, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x00]));
        done({
          associated: true,
          status: 'Connected',
          pduType: 'A-ASSOCIATE-AC (0x02)',
          message: `DICOM Association ACCEPTED by ${calledAET} at ${host}:${port} (Verification SOP Class).`,
        });
      } else if (pduType === 0x03) {
        const result = chunk[7];
        const source = chunk[8];
        const reason = chunk[9];
        done({
          associated: false,
          status: 'Error',
          pduType: 'A-ASSOCIATE-RJ (0x03)',
          details: { result, source, reason },
          message: `DICOM Association REJECTED by ${host}:${port} (result=${result}, source=${source}, reason=${reason}). Verify Calling/Called AE Titles and Hitachi DICOM allowlist.`,
        });
      } else if (pduType === 0x07) {
        done({
          associated: false,
          status: 'Error',
          pduType: 'A-ABORT (0x07)',
          message: `DICOM Association ABORTED by peer at ${host}:${port}.`,
        });
      } else {
        done({
          associated: false,
          status: 'Error',
          pduType: `UNKNOWN (0x${pduType.toString(16)})`,
          message: `Port ${port} on ${host} responded with non-DICOM protocol bytes (0x${pduType.toString(16)}).`,
        });
      }
    });

    socket.once('timeout', () => {
      done({
        associated: false,
        status: 'Unreachable',
        code: 'ETIMEDOUT',
        message: `DICOM association timed out after ${timeoutMs}ms waiting for ${host}:${port}.`,
      });
    });

    socket.once('error', (err) => {
      done({
        associated: false,
        status: 'Unreachable',
        code: err.code || 'DICOM_TCP_ERROR',
        message: `Unable to establish DICOM TCP link to ${host}:${port}: ${err.message}`,
      });
    });

    try {
      socket.connect(Number(port), String(host).trim());
    } catch (err) {
      done({
        associated: false,
        status: 'Error',
        message: `Invalid DICOM target (${host}:${port}): ${err.message}`,
      });
    }
  });
}

export async function checkOrthancServer(httpUrl, username = '', password = '', timeoutMs = 4500) {
  const cleanUrl = String(httpUrl || 'http://127.0.0.1:8042').replace(/\/+$/, '');
  const headers = {};
  if (username) {
    headers.Authorization = `Basic ${Buffer.from(`${username}:${password || ''}`).toString('base64')}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  try {
    const sysRes = await fetch(`${cleanUrl}/system`, { headers, signal: controller.signal });
    if (!sysRes.ok) {
      return {
        online: false,
        httpStatus: sysRes.status,
        latencyMs: Date.now() - started,
        message: `Orthanc server responded with HTTP ${sysRes.status} (${sysRes.statusText}). Verify Orthanc credentials/URL.`,
      };
    }
    const system = await sysRes.json();

    let statistics = null;
    try {
      const statRes = await fetch(`${cleanUrl}/statistics`, { headers, signal: controller.signal });
      if (statRes.ok) statistics = await statRes.json();
    } catch {
      // optional
    }

    return {
      online: true,
      latencyMs: Date.now() - started,
      system,
      statistics,
      message: `Orthanc ${system.Version || ''} is online (AE Title: ${system.DicomAet || 'N/A'}, DICOM Port: ${system.DicomPort || 'N/A'}).`,
    };
  } catch (err) {
    return {
      online: false,
      latencyMs: Date.now() - started,
      code: err.name === 'AbortError' ? 'ETIMEDOUT' : err.code || 'ORTHANC_UNREACHABLE',
      message: `Orthanc server at ${cleanUrl} is unreachable: ${err.name === 'AbortError' ? 'Connection timed out' : err.message}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
